import { Mailbox } from './mailbox';
import { MailpitProvider } from './providers/mailpit';
import { SendgridMockProvider } from './providers/sendgridMock';
import { MAIL_PROVIDERS, type MailProvider, type MailProviderName, type MailProviderOptions } from './types';

export { decodeEntities, type EmailQuery, extractLinks, Mailbox, type MailboxClock } from './mailbox';
export { MailpitProvider } from './providers/mailpit';
export { SendgridMockProvider } from './providers/sendgridMock';
export * from './types';

export function parseMailProvider(value: string): MailProviderName {
  const name = value.trim().toLowerCase();
  if (!(MAIL_PROVIDERS as readonly string[]).includes(name)) {
    throw new Error(`Unknown mail provider "${value}". Use one of: ${MAIL_PROVIDERS.join(', ')}`);
  }
  return name as MailProviderName;
}

export function createMailProvider(name: MailProviderName, options: MailProviderOptions): MailProvider {
  switch (name) {
    case 'sendgrid-mock':
      return new SendgridMockProvider(options);
    case 'mailpit':
      return new MailpitProvider(options);
  }
}

/** Grace for the catcher's clock running slightly behind the runner's. */
export const CLOCK_SKEW_MS = 2_000;

export function createMailbox(name: MailProviderName, options: MailProviderOptions, now = Date.now()): Mailbox {
  return new Mailbox(createMailProvider(name, options), new Date(now - CLOCK_SKEW_MS));
}
