import type { MailProvider, MailProviderOptions, ReceivedEmail } from '../types';
import { getJson } from './http';

/** One email as `ghashange/sendgrid-mock` stores it (the SendGrid v3 mail/send body plus a timestamp). */
interface SendgridMockMail {
  datetime: string;
  subject: string;
  personalizations?: { to?: { email: string }[] }[];
  content?: { type?: string; value: string }[];
}

/**
 * Reads a SendGrid API mock: the app under test posts to `/v3/mail/send` as it would to SendGrid, and the mock
 * keeps the mail in memory behind `GET /api/mails?to=<address>`.
 */
export class SendgridMockProvider implements MailProvider {
  readonly name = 'sendgrid-mock';

  constructor(private readonly options: MailProviderOptions) {}

  async fetchMessages(to: string): Promise<ReceivedEmail[]> {
    // The mock returns the newest 20 by default; one test's address never gets close to 100.
    const mails = await getJson<SendgridMockMail[]>(
      this.name,
      this.options,
      `/api/mails?to=${encodeURIComponent(to)}&pageSize=100`,
    );
    return mails.map(toReceivedEmail);
  }
}

export function toReceivedEmail(mail: SendgridMockMail): ReceivedEmail {
  const content = mail.content ?? [];
  const html = content.filter(part => part.type !== 'text/plain').map(part => part.value);
  const text = content.filter(part => part.type === 'text/plain').map(part => part.value);
  return {
    to: (mail.personalizations ?? []).flatMap(p => (p.to ?? []).map(recipient => recipient.email.toLowerCase())),
    subject: mail.subject,
    sentAt: new Date(mail.datetime),
    html: html.join('\n'),
    ...(text.length ? { text: text.join('\n') } : {}),
  };
}
