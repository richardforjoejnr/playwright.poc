import { expect, test } from '../../support/fixtures';
import { generateEmail } from '../../support/helper/utils/helpers/dataGenerators';
import { sendTestEmail } from './sendTestEmail';

/**
 * The mailbox fixture end to end, against a real mail catcher. `npx playwright test --project=email` starts Mailpit
 * from docker-compose.mail.yml (a project-specific webServer) and points the mailbox at it. Elsewhere it is skipped.
 */
test.describe('Email @email', () => {
  test.use({ role: null });

  test.beforeAll(async ({ request, mailCatcher }) => {
    test.skip(!mailCatcher.provider || !mailCatcher.apiUrl, 'No mail catcher configured');
    const reachable = await request
      .get(mailCatcher.apiUrl as string, { timeout: 3_000 })
      .then(r => r.status() < 500)
      .catch(() => false);
    test.skip(!reachable, `Mail catcher not reachable at ${mailCatcher.apiUrl}`);
  });

  test('reads a password-reset link from the email sent to this test', async ({ mailbox, mailCatcher, request }) => {
    const to = generateEmail('reset');
    await test.step('the app sends the email', async () => {
      await sendTestEmail(request, mailCatcher.provider ?? 'mailpit', mailCatcher.apiUrl as string, {
        to,
        subject: 'Reset your password',
        html: '<p>Hi</p><a href="https://app.example.com/inventory.html?token=abc&amp;lang=en">Reset</a>',
      });
    });

    const path = await mailbox.linkFor({ to, subject: /reset your password/i }, /token=/);
    // A path, not a URL: a test opens it on its own baseURL (`page.goto(path)`), whatever domain the email names.
    expect(path).toBe('/inventory.html?token=abc&lang=en');
  });

  test('sees no email for an address nothing was sent to', async ({ mailbox }) => {
    await mailbox.expectNoEmail({ to: generateEmail('nobody') }, { within: 1_000 });
  });
});
