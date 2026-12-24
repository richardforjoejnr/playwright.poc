import { expect, type Page } from '@playwright/test';

import type { RoleCredentials } from '../auth/roles';
import LoginFormComponent from '../components/LoginForm.component';
import BasePage from './Base.page';

/** The sign-in page; also where a signed-out visitor is sent. */
export default class LoginPage extends BasePage {
  readonly form: LoginFormComponent;

  constructor(page: Page) {
    super(page, '/');
    this.form = new LoginFormComponent(page);
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  async login(credentials: RoleCredentials): Promise<void> {
    await this.form.signIn(credentials);
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldBeLoaded(): Promise<void> {
    await expect(this.page).toHaveTitle('Swag Labs');
    await this.form.shouldBeReady();
  }

  /** Refused, with this message: a bad login, or a signed-in page visited without a session. */
  async shouldShowError(message: string | RegExp): Promise<void> {
    await this.form.shouldShowError(message);
  }
}
