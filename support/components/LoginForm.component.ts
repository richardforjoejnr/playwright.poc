import { expect, type Locator, test } from '@playwright/test';

import type { RoleCredentials } from '../auth/roles';
import BaseComponent from './Base.component';

/** The sign-in form. */
export default class LoginFormComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.locator('form');
  }

  get usernameField(): Locator {
    return this.root.getByTestId('username');
  }

  get passwordField(): Locator {
    return this.root.getByTestId('password');
  }

  get submitButton(): Locator {
    return this.root.getByTestId('login-button');
  }

  get errorMessage(): Locator {
    return this.root.getByTestId('error');
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  /** One report step, with the user as its subtitle and params (never the password). */
  async signIn({ username, password }: RoleCredentials): Promise<void> {
    await test.step(
      'Log in',
      async () => {
        await this.usernameField.fill(username);
        await this.passwordField.fill(password);
        await this.submitButton.click();
      },
      { box: true, subtitle: `as ${username}`, params: { username } },
    );
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldBeReady(): Promise<void> {
    await expect(this.usernameField).toBeVisible();
    await expect(this.passwordField).toBeVisible();
    await expect(this.submitButton).toBeEnabled();
  }

  async shouldShowError(message: string | RegExp): Promise<void> {
    await expect(this.errorMessage).toContainText(message);
  }
}
