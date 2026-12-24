import { type APIRequestContext, test as base } from '@playwright/test';

import config from '../../config';
import { TIMEOUTS } from '../helper/constants';
import { createMailbox, type Mailbox, type MailProviderName } from '../helper/utils/email';
import { sendTestEmail, type TestEmail } from '../helper/utils/email/sendTestEmail';

export type { EmailQuery, ReceivedEmail } from '../helper/utils/email';
export { Mailbox } from '../helper/utils/email';

export interface MailCatcher {
  provider?: MailProviderName | undefined;
  apiUrl?: string | undefined;
}

export interface MailSender {
  /** Sends an email through the catcher, standing in for the app under test (which would send it itself). */
  send(email: TestEmail): Promise<void>;
}

/** Whether the catcher's API answers; a test that needs it is skipped otherwise, instead of failing on a timeout. */
async function isReachable(request: APIRequestContext, apiUrl: string): Promise<boolean> {
  return request
    .get(apiUrl, { timeout: TIMEOUTS.SHORT })
    .then(response => response.status() < 500)
    .catch(() => false);
}

type ConfiguredCatcher = { provider: MailProviderName; apiUrl: string };

/**
 * `mailCatcher` (worker option): which catcher to read, from the environment's config or MAIL_PROVIDER / MAIL_API_URL,
 * or set by a project (see the `email` project in playwright.config.ts).
 *
 * `mailbox`: the email sent during this test. `mailSender`: sends one through the catcher, for examples and for
 * apps that can't send to it. A test that asks for either is skipped where no catcher is configured or reachable.
 * Send to addresses of the test's own: the mailbox hides email sent before the test, not email other tests send.
 */
export const mailboxFixture = base.extend<
  { mailbox: Mailbox; mailSender: MailSender; reachableCatcher: ConfiguredCatcher },
  { mailCatcher: MailCatcher }
>({
  mailCatcher: [
    { provider: config.mailProvider, apiUrl: config.mailApiUrl },
    { option: true, scope: 'worker' },
  ],

  reachableCatcher: async ({ mailCatcher: { provider, apiUrl }, request }, use, testInfo) => {
    testInfo.skip(!provider || !apiUrl, 'No mail catcher configured (MAIL_PROVIDER / MAIL_API_URL)');
    if (!provider || !apiUrl) return;
    testInfo.skip(!(await isReachable(request, apiUrl)), `Mail catcher not reachable at ${apiUrl}`);
    await use({ provider, apiUrl });
  },

  mailbox: async ({ reachableCatcher: { provider, apiUrl } }, use) => {
    const apiKey = process.env.MAIL_API_KEY;
    await use(createMailbox(provider, { baseUrl: apiUrl, ...(apiKey ? { apiKey } : {}) }));
  },

  mailSender: async ({ reachableCatcher: { provider, apiUrl }, request }, use) => {
    await use({ send: email => sendTestEmail(request, provider, apiUrl, email) });
  },
});
