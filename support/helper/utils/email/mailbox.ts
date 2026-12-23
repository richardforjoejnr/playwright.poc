import type { MailProvider, ReceivedEmail } from './types';

export interface EmailQuery {
  to: string;
  /** Exact subject line, or a pattern it must match. */
  subject?: string | RegExp;
}

export interface MailboxClock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const realClock: MailboxClock = {
  now: () => Date.now(),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
};

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#x3D;': '=', '&#x3d;': '=', '&#61;': '=' };

/** Undoes the HTML entities mail templates put in link URLs. */
export const decodeEntities = (value: string) =>
  value.replace(/&amp;|&quot;|&#x3D;|&#x3d;|&#61;/g, m => ENTITIES[m] ?? m);

const describeQuery = ({ to, subject }: EmailQuery) =>
  `email to ${to}${subject ? ` with subject ${String(subject)}` : ''}`;

/**
 * The email sent during one test, read through a `MailProvider`.
 *
 * A mail catcher is shared by every worker and every earlier run, so a lookup always filters on the recipient (each
 * test should use addresses of its own) and on `since`, the moment the mailbox was created. Nothing is ever deleted:
 * clearing the catcher would delete email that tests running in parallel are waiting for.
 */
export class Mailbox {
  constructor(
    private readonly provider: MailProvider,
    /** Email sent before this moment belongs to someone else and is ignored. */
    readonly since: Date,
    private readonly clock: MailboxClock = realClock,
  ) {}

  /** Every matching email sent since the mailbox was created, oldest first. */
  async list({ to, subject }: EmailQuery): Promise<ReceivedEmail[]> {
    const recipient = to.toLowerCase();
    const mails = await this.provider.fetchMessages(to);
    return mails
      .filter(mail => mail.sentAt.getTime() >= this.since.getTime())
      .filter(mail => mail.to.includes(recipient))
      .filter(mail => matchesSubject(mail.subject, subject))
      .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());
  }

  /** Polls until a matching email arrives and returns the newest. Apps usually send after they answer, so poll. */
  async waitForEmail(
    query: EmailQuery,
    { timeout = 30_000, interval = 500 }: { timeout?: number; interval?: number } = {},
  ): Promise<ReceivedEmail> {
    const deadline = this.clock.now() + timeout;
    for (;;) {
      const found = await this.list(query);
      const newest = found.at(-1);
      if (newest) return newest;
      if (this.clock.now() >= deadline) throw new Error(`No ${describeQuery(query)} arrived within ${timeout} ms`);
      await this.clock.sleep(interval);
    }
  }

  /**
   * Throws if anything matching arrives within `within` ms. Absence can only be shown by waiting, so prefer a positive
   * check where there is one.
   * @param after - only count email sent from this moment, e.g. just before an action that must not send one
   */
  async expectNoEmail(query: EmailQuery, { within = 5_000, after }: { within?: number; after?: Date } = {}) {
    await this.clock.sleep(within);
    const emails = (await this.list(query)).filter(email => !after || email.sentAt.getTime() >= after.getTime());
    if (emails.length) {
      const subjects = emails.map(email => `"${email.subject}"`).join(', ');
      throw new Error(`Expected no ${describeQuery(query)} within ${within} ms, got ${emails.length}: ${subjects}`);
    }
  }

  /**
   * The first link in the email whose URL matches `pattern`, as a path and query. Apps often build links from their
   * own public domain, which need not be the host this run reaches them on, so navigate to the path with `baseURL`.
   */
  linkPath(email: ReceivedEmail, pattern: RegExp): string {
    const href = findLink(email, pattern);
    const url = new URL(href, 'http://relative.invalid');
    return `${url.pathname}${url.search}`;
  }

  /** Waits for the email and returns the path of its first link matching `pattern`. */
  async linkFor(query: EmailQuery, pattern: RegExp, options?: { timeout?: number }): Promise<string> {
    return this.linkPath(await this.waitForEmail(query, options), pattern);
  }
}

function matchesSubject(actual: string, expected: string | RegExp | undefined): boolean {
  if (expected === undefined) return true;
  return typeof expected === 'string' ? actual === expected : expected.test(actual);
}

/** All `href`s in the HTML body, else all URLs in the text body. */
export function extractLinks(email: ReceivedEmail): string[] {
  const hrefs = [...email.html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(m => decodeEntities(m[1] ?? ''));
  if (hrefs.length) return hrefs;
  return [...(email.text ?? '').matchAll(/https?:\/\/[^\s<>"')]+/g)].map(m => m[0]);
}

function findLink(email: ReceivedEmail, pattern: RegExp): string {
  const links = extractLinks(email);
  const href = links.find(link => pattern.test(link));
  if (!href) {
    throw new Error(
      `No link matching ${pattern} in "${email.subject}" to ${email.to.join(', ')}: ${links.join(' | ')}`,
    );
  }
  return href;
}
