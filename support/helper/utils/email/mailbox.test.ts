import { describe, expect, it } from 'vitest';

import { createMailProvider, decodeEntities, extractLinks, Mailbox, type MailboxClock, parseMailProvider } from '.';
import type { MailProvider, ReceivedEmail } from './types';

const since = new Date('2026-01-01T10:00:00Z');

const email = (overrides: Partial<ReceivedEmail> = {}): ReceivedEmail => ({
  to: ['me@example.com'],
  subject: 'Reset your password',
  sentAt: new Date('2026-01-01T10:00:05Z'),
  html: '<a href="https://app.example.com/reset?token=abc&amp;lang=en">Reset</a>',
  ...overrides,
});

class FakeProvider implements MailProvider {
  readonly name = 'fake';
  calls: string[] = [];
  constructor(private readonly responses: ReceivedEmail[][]) {}
  async fetchMessages(to: string) {
    this.calls.push(to);
    return this.responses[Math.min(this.calls.length - 1, this.responses.length - 1)] ?? [];
  }
}

/** A clock that only moves when the mailbox sleeps, so polling tests run instantly. */
const fakeClock = (): MailboxClock & { slept: number[] } => {
  let now = 0;
  const slept: number[] = [];
  return {
    slept,
    now: () => now,
    sleep: async ms => {
      slept.push(ms);
      now += ms;
    },
  };
};

describe('Mailbox.list', () => {
  it('keeps only email to the recipient, sent since the mailbox started, oldest first', async () => {
    const newer = email({ subject: 'b', sentAt: new Date('2026-01-01T10:00:09Z') });
    const older = email({ subject: 'a', sentAt: new Date('2026-01-01T10:00:01Z') });
    const provider = new FakeProvider([
      [
        newer,
        email({ subject: 'before', sentAt: new Date('2026-01-01T09:59:59Z') }),
        email({ subject: 'other', to: ['someone@example.com'] }),
        older,
      ],
    ]);
    const mails = await new Mailbox(provider, since).list({ to: 'ME@example.com' });
    expect(mails.map(m => m.subject)).toEqual(['a', 'b']);
    expect(provider.calls).toEqual(['ME@example.com']);
  });

  it('includes email sent at exactly the start', async () => {
    const mails = await new Mailbox(new FakeProvider([[email({ sentAt: since })]]), since).list({
      to: 'me@example.com',
    });
    expect(mails).toHaveLength(1);
  });

  it('filters by exact subject or by pattern', async () => {
    const box = new Mailbox(new FakeProvider([[email(), email({ subject: 'Welcome' })]]), since);
    expect((await box.list({ to: 'me@example.com', subject: 'Welcome' })).map(m => m.subject)).toEqual(['Welcome']);
    expect((await box.list({ to: 'me@example.com', subject: /reset/i })).map(m => m.subject)).toEqual([
      'Reset your password',
    ]);
    expect(await box.list({ to: 'me@example.com', subject: 'Reset' })).toEqual([]);
  });
});

describe('Mailbox.waitForEmail', () => {
  it('polls until the email arrives and returns the newest match', async () => {
    const clock = fakeClock();
    const first = email({ subject: 'first', sentAt: new Date('2026-01-01T10:00:01Z') });
    const second = email({ subject: 'second', sentAt: new Date('2026-01-01T10:00:02Z') });
    const provider = new FakeProvider([[], [], [second, first]]);
    const found = await new Mailbox(provider, since, clock).waitForEmail({ to: 'me@example.com' }, { interval: 250 });
    expect(found.subject).toBe('second');
    expect(provider.calls).toHaveLength(3);
    expect(clock.slept).toEqual([250, 250]);
  });

  it('gives up after the timeout, naming what it waited for', async () => {
    const clock = fakeClock();
    const box = new Mailbox(new FakeProvider([[]]), since, clock);
    await expect(
      box.waitForEmail({ to: 'me@example.com', subject: 'Hi' }, { timeout: 1_000, interval: 400 }),
    ).rejects.toThrow('No email to me@example.com with subject Hi arrived within 1000 ms');
    expect(clock.slept).toEqual([400, 400, 400]);
  });

  it('returns at once when the email is already there, without sleeping', async () => {
    const clock = fakeClock();
    await new Mailbox(new FakeProvider([[email()]]), since, clock).waitForEmail({ to: 'me@example.com' });
    expect(clock.slept).toEqual([]);
  });
});

describe('Mailbox.expectNoEmail', () => {
  it('waits out the window, then passes when nothing arrived', async () => {
    const clock = fakeClock();
    await new Mailbox(new FakeProvider([[]]), since, clock).expectNoEmail({ to: 'me@example.com' }, { within: 3_000 });
    expect(clock.slept).toEqual([3_000]);
  });

  it('fails when a matching email arrived, listing its subject', async () => {
    const box = new Mailbox(new FakeProvider([[email()]]), since, fakeClock());
    await expect(box.expectNoEmail({ to: 'me@example.com' })).rejects.toThrow(
      'Expected no email to me@example.com within 5000 ms, got 1: "Reset your password"',
    );
  });

  it('only counts email sent from `after`', async () => {
    const box = new Mailbox(new FakeProvider([[email()]]), since, fakeClock());
    await box.expectNoEmail({ to: 'me@example.com' }, { after: new Date('2026-01-01T10:00:06Z') });
    await expect(
      box.expectNoEmail({ to: 'me@example.com' }, { after: new Date('2026-01-01T10:00:05Z') }),
    ).rejects.toThrow(/got 1/);
  });
});

describe('links', () => {
  const box = new Mailbox(new FakeProvider([[email()]]), since, fakeClock());

  it('returns the path and query of the first matching link, with entities decoded', () => {
    expect(box.linkPath(email(), /token=/)).toBe('/reset?token=abc&lang=en');
  });

  it('accepts relative links and single-quoted hrefs', () => {
    expect(box.linkPath(email({ html: "<a href='/verify?code=1'>Go</a>" }), /verify/)).toBe('/verify?code=1');
  });

  it('falls back to URLs in the text body when there is no HTML link', () => {
    const plain = email({ html: '', text: 'Open https://app.example.com/verify?code=9 to continue.' });
    expect(extractLinks(plain)).toEqual(['https://app.example.com/verify?code=9']);
    expect(box.linkPath(plain, /verify/)).toBe('/verify?code=9');
  });

  it('names the email and the links it has when none matches', () => {
    expect(() => box.linkPath(email(), /nope/)).toThrow(
      'No link matching /nope/ in "Reset your password" to me@example.com: https://app.example.com/reset?token=abc&lang=en',
    );
  });

  it('linkFor waits for the email and returns its link', async () => {
    expect(await box.linkFor({ to: 'me@example.com' }, /reset/)).toBe('/reset?token=abc&lang=en');
  });

  it('decodes each entity mail templates use', () => {
    expect(decodeEntities('a&amp;b&quot;c&#x3D;d&#x3d;e&#61;f&lt;')).toBe('a&b"c=d=e=f&lt;');
  });
});

describe('providers', () => {
  it('parses provider names case-insensitively and refuses unknown ones', () => {
    expect(parseMailProvider(' Mailpit ')).toBe('mailpit');
    expect(parseMailProvider('sendgrid-mock')).toBe('sendgrid-mock');
    expect(() => parseMailProvider('smtp')).toThrow('Unknown mail provider "smtp". Use one of: sendgrid-mock, mailpit');
  });

  it('creates the provider for each name', () => {
    expect(createMailProvider('mailpit', { baseUrl: 'http://x' }).name).toBe('mailpit');
    expect(createMailProvider('sendgrid-mock', { baseUrl: 'http://x' }).name).toBe('sendgrid-mock');
  });
});
