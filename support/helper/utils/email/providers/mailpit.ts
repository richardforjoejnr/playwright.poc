import type { MailProvider, MailProviderOptions, ReceivedEmail } from '../types';
import { getJson } from './http';

interface MailpitAddress {
  Address: string;
}

interface MailpitSummary {
  ID: string;
  To?: MailpitAddress[] | null;
  Cc?: MailpitAddress[] | null;
  Bcc?: MailpitAddress[] | null;
  Subject: string;
  Created: string;
}

interface MailpitMessage {
  ID: string;
  Date: string;
  HTML?: string;
  Text?: string;
}

const addresses = (list: MailpitAddress[] | null | undefined) => (list ?? []).map(a => a.Address.toLowerCase());

/**
 * Reads Mailpit (https://mailpit.axllent.org), an SMTP catcher: the app under test sends real SMTP to it, and its REST
 * API lists messages at `/api/v1/messages` and serves each body at `/api/v1/message/{id}`.
 */
export class MailpitProvider implements MailProvider {
  readonly name = 'mailpit';

  constructor(
    private readonly options: MailProviderOptions,
    /** The newest messages to look through. */
    private readonly limit = 200,
  ) {}

  async fetchMessages(to: string): Promise<ReceivedEmail[]> {
    const wanted = to.toLowerCase();
    const { messages } = await getJson<{ messages: MailpitSummary[] }>(
      this.name,
      this.options,
      `/api/v1/messages?limit=${this.limit}`,
    );
    const recipients = (summary: MailpitSummary) => [
      ...addresses(summary.To),
      ...addresses(summary.Cc),
      ...addresses(summary.Bcc),
    ];
    const mine = messages.filter(summary => recipients(summary).includes(wanted));
    return Promise.all(
      mine.map(async summary => {
        const message = await getJson<MailpitMessage>(
          this.name,
          this.options,
          `/api/v1/message/${encodeURIComponent(summary.ID)}`,
        );
        return {
          to: recipients(summary),
          subject: summary.Subject,
          sentAt: new Date(summary.Created || message.Date),
          html: message.HTML ?? '',
          ...(message.Text ? { text: message.Text } : {}),
        };
      }),
    );
  }
}
