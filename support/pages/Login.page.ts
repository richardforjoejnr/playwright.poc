import { expect, type Locator, type Page, test } from '@playwright/test';

import type { RoleCredentials } from '../auth/roles';
import BasePage from './Base.page';

export default class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page, '/');
  }

  get loginForm(): Locator {
    return this.page.locator('form');
  }

  get usernameField(): Locator {
    return this.page.getByTestId('username');
  }

  get passwordField(): Locator {
    return this.page.getByTestId('password');
  }

  get loginButton(): Locator {
    return this.page.getByTestId('login-button');
  }

  get errorMessage(): Locator {
    return this.page.getByTestId('error');
  }

  /** One report step, with the user as its subtitle and params (never the password). */
  async login({ username, password }: RoleCredentials): Promise<void> {
    await test.step(
      'Log in',
      async () => {
        await this.usernameField.fill(username);
        await this.passwordField.fill(password);
        await this.loginButton.click();
      },
      { box: true, subtitle: `as ${username}`, params: { username } },
    );
  }

  async shouldBeLoaded(): Promise<void> {
    await expect(this.page).toHaveTitle('Swag Labs');
    await expect(this.usernameField).toBeVisible();
    await expect(this.passwordField).toBeVisible();
    await expect(this.loginButton).toBeEnabled();
  }

  async shouldShowError(message: string | RegExp): Promise<void> {
    await expect(this.errorMessage).toContainText(message);
  }
}
