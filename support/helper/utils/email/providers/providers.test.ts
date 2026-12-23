import { describe, expect, it } from 'vitest';

import { authHeaders } from './http';
import { MailpitProvider } from './mailpit';
import { SendgridMockProvider, toReceivedEmail } from './sendgridMock';

type Call = { url: string; headers: Record<string, string> };

/** A `fetch` that answers from a URL → body map and records each call. */
const fakeFetch = (routes: Record<string, unknown>, status = 200) => {
  const calls: Call[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const body = routes[url];
    return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : status });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
};

describe('SendgridMockProvider', () => {
  it('asks for the recipient, up to 100 mails, and maps them', async () => {
    const { fetch, calls } = fakeFetch({
      'http://mock/api/mails?to=a%2Bb%40example.com&pageSize=100': [
        {
          datetime: '2026-01-01T10:00:00Z',
          subject: 'Hi',
          personalizations: [{ to: [{ email: 'A+B@example.com' }] }, { to: [{ email: 'c@example.com' }] }],
          content: [
            { type: 'text/plain', value: 'plain' },
            { type: 'text/html', value: '<p>html</p>' },
          ],
        },
      ],
    });
    const mails = await new SendgridMockProvider({ baseUrl: 'http://mock/', fetch, apiKey: 'k' }).fetchMessages(
      'a+b@example.com',
    );
    expect(mails).toEqual([
      {
        to: ['a+b@example.com', 'c@example.com'],
        subject: 'Hi',
        sentAt: new Date('2026-01-01T10:00:00Z'),
        html: '<p>html</p>',
        text: 'plain',
      },
    ]);
    expect(calls[0]?.headers.Authorization).toBe('Bearer k');
  });

  it('copes with a mail that has no recipients or content', () => {
    expect(toReceivedEmail({ datetime: '2026-01-01T10:00:00Z', subject: 's' })).toEqual({
      to: [],
      subject: 's',
      sentAt: new Date('2026-01-01T10:00:00Z'),
      html: '',
    });
  });

  it('names the provider and path when the mock answers with an error', async () => {
    const { fetch } = fakeFetch({});
    await expect(new SendgridMockProvider({ baseUrl: 'http://mock', fetch }).fetchMessages('x@y.z')).rejects.toThrow(
      'sendgrid-mock answered 404 for GET /api/mails?to=x%40y.z&pageSize=100',
    );
  });
});

describe('MailpitProvider', () => {
  it('lists messages, keeps those to the address in To, Cc or Bcc, and reads each body', async () => {
    const { fetch, calls } = fakeFetch({
      'http://pit/api/v1/messages?limit=50': {
        messages: [
          { ID: '1', To: [{ Address: 'Me@Example.com' }], Subject: 'One', Created: '2026-01-01T10:00:01Z' },
          { ID: '2', To: [{ Address: 'other@example.com' }], Subject: 'Two', Created: '2026-01-01T10:00:02Z' },
          { ID: '3', To: null, Bcc: [{ Address: 'me@example.com' }], Subject: 'Three', Created: '' },
        ],
      },
      'http://pit/api/v1/message/1': { ID: '1', Date: '2026-01-01T10:00:00Z', HTML: '<a href="/x">x</a>', Text: 't' },
      'http://pit/api/v1/message/3': { ID: '3', Date: '2026-01-01T10:00:03Z' },
    });
    const mails = await new MailpitProvider({ baseUrl: 'http://pit', fetch, apiKey: 'u:p' }, 50).fetchMessages(
      'me@example.com',
    );
    expect(mails).toEqual([
      {
        to: ['me@example.com'],
        subject: 'One',
        sentAt: new Date('2026-01-01T10:00:01Z'),
        html: '<a href="/x">x</a>',
        text: 't',
      },
      { to: ['me@example.com'], subject: 'Three', sentAt: new Date('2026-01-01T10:00:03Z'), html: '' },
    ]);
    expect(calls.map(c => c.url)).toEqual([
      'http://pit/api/v1/messages?limit=50',
      'http://pit/api/v1/message/1',
      'http://pit/api/v1/message/3',
    ]);
    expect(calls[0]?.headers.Authorization).toBe(`Basic ${Buffer.from('u:p').toString('base64')}`);
  });
});

describe('authHeaders', () => {
  it('sends nothing without a key', () => {
    expect(authHeaders(undefined)).toEqual({});
    expect(authHeaders('')).toEqual({});
  });
});
