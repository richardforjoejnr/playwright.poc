/** One email as a mail catcher stores it, reduced to what tests read. */
export interface ReceivedEmail {
  /** Recipient addresses, lower-cased. */
  to: string[];
  subject: string;
  sentAt: Date;
  html: string;
  text?: string;
}

/**
 * A mail catcher's HTTP API. Implementations only fetch; filtering by time and subject, polling and link
 * extraction live in `Mailbox`, so every provider behaves the same.
 */
export interface MailProvider {
  readonly name: string;
  /** Messages the catcher holds for `to` (it may return others too; `Mailbox` filters again). */
  fetchMessages(to: string): Promise<ReceivedEmail[]>;
}

export const MAIL_PROVIDERS = ['sendgrid-mock', 'mailpit'] as const;
export type MailProviderName = (typeof MAIL_PROVIDERS)[number];

export interface MailProviderOptions {
  /** Root of the catcher's HTTP API, e.g. `http://localhost:8025`. */
  baseUrl: string;
  /** `user:password` is sent as Basic auth, anything else as a Bearer token. */
  apiKey?: string;
  /** Injected in unit tests. */
  fetch?: typeof fetch;
}
