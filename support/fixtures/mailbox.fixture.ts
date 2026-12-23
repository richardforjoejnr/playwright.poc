import { test as base } from '@playwright/test';

import config from '../../config';
import { createMailbox, type Mailbox, type MailProviderName } from '../helper/utils/email';

export type { EmailQuery, ReceivedEmail } from '../helper/utils/email';
export { Mailbox } from '../helper/utils/email';

export interface MailCatcher {
  provider?: MailProviderName | undefined;
  apiUrl?: string | undefined;
}

/**
 * `mailCatcher` (worker option): which catcher to read, from the environment's config or MAIL_PROVIDER / MAIL_API_URL,
 * or set by a project (see the `email` project in playwright.config.ts).
 *
 * `mailbox`: the email sent during this test. A test that asks for it is skipped where no catcher is configured. Send
 * to addresses of the test's own: the mailbox hides email sent before the test, not email other tests send meanwhile.
 */
export const mailboxFixture = base.extend<{ mailbox: Mailbox }, { mailCatcher: MailCatcher }>({
  mailCatcher: [
    { provider: config.mailProvider, apiUrl: config.mailApiUrl },
    { option: true, scope: 'worker' },
  ],

  mailbox: async ({ mailCatcher: { provider, apiUrl } }, use, testInfo) => {
    testInfo.skip(!provider || !apiUrl, 'No mail catcher configured (MAIL_PROVIDER / MAIL_API_URL)');
    if (!provider || !apiUrl) return;
    const apiKey = process.env.MAIL_API_KEY;
    await use(createMailbox(provider, { baseUrl: apiUrl, ...(apiKey ? { apiKey } : {}) }));
  },
});
