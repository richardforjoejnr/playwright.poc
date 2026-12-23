import type { APIRequestContext } from '@playwright/test';

import type { MailProviderName } from '../../support/helper/utils/email';

export interface TestEmail {
  to: string;
  subject: string;
  html: string;
}

/**
 * Sends an email through the catcher's own API, standing in for the app under test so the example runs anywhere a
 * catcher does. In a real suite the app sends it, e.g. after "Forgot password".
 */
export async function sendTestEmail(
  request: APIRequestContext,
  provider: MailProviderName,
  baseUrl: string,
  { to, subject, html }: TestEmail,
): Promise<void> {
  const from = 'no-reply@example.com';
  const response =
    provider === 'mailpit'
      ? await request.post(`${baseUrl}/api/v1/send`, {
          data: { From: { Email: from }, To: [{ Email: to }], Subject: subject, HTML: html },
        })
      : await request.post(`${baseUrl}/v3/mail/send`, {
          headers: { Authorization: `Bearer ${process.env.MAIL_API_KEY || 'sendgrid-mock-key'}` },
          data: {
            from: { email: from },
            personalizations: [{ to: [{ email: to }] }],
            subject,
            content: [{ type: 'text/html', value: html }],
          },
        });
  if (!response.ok()) throw new Error(`Sending through ${provider} failed: ${response.status()}`);
}
