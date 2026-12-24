import { expect, test } from '../../support/fixtures';
import { TIMEOUTS } from '../../support/helper/constants';
import { generateEmail } from '../../support/helper/utils/helpers/dataGenerators';

/**
 * The mailbox fixture end to end, against a real mail catcher. `npx playwright test --project=email` starts Mailpit
 * from docker-compose.mail.yml (a project-specific webServer) and points the mailbox at it. Elsewhere it is skipped.
 */
test.describe('Email', { tag: '@email' }, () => {
  test.use({ role: null });

  test.describe('A test reads the email sent to its own address', () => {
    test('the reset link in a "Reset your password" email is found', async ({ mailbox, mailSender }) => {
      // Arrange
      const to = generateEmail('reset');
      await mailSender.send({
        to,
        subject: 'Reset your password',
        html: '<p>Hi</p><a href="https://app.example.com/inventory.html?token=abc&amp;lang=en">Reset</a>',
      });

      // Act
      const resetLink = await mailbox.linkFor({ to, subject: /reset your password/i }, /token=/);

      // Assert: a path, not a URL, so a test opens it on its own baseURL whatever domain the email names
      expect(resetLink).toBe('/inventory.html?token=abc&lang=en');
    });

    test('an address nothing was sent to has no email', async ({ mailbox }) => {
      // Arrange
      const nobody = generateEmail('nobody');

      // Act + Assert: waits the window out, and fails if anything arrives
      await mailbox.expectNoEmail({ to: nobody }, { within: TIMEOUTS.SHORT });
    });
  });
});
