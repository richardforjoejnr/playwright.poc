import { expect, type Page } from '@playwright/test';

import PageStateComponent from '../components/PageState.component';

/**
 * What every page object shares: its path, `visit`, and `pageState` (globals, storage, network, timing).
 *
 * The rules this suite follows (see CONTRIBUTING.md):
 * - Specs never touch `page` or a locator: they call page objects and their components.
 * - Page objects are built from components (support/components/), which they create and expose; page-level methods
 *   are the journeys that span components (`logout` = open the menu, then log out).
 * - Locators are getters, not field initialisers: since Playwright 1.65 class fields follow `useDefineForClassFields`,
 *   so an initialiser such as `readonly button = this.page.getByRole(…)` would run before `page` is assigned.
 * - Locators prefer data-test ids (`testIdAttribute` is `data-test`), then roles, then text; CSS is a last resort.
 * - Actions act and return data, never assert. Verifications are named `should…` and hold every assertion, all
 *   web-first, so nothing waits on a timer.
 */
export default abstract class BasePage {
  /** Browser-level state: what the page can't show on screen. */
  readonly pageState: PageStateComponent;

  constructor(
    protected readonly page: Page,
    /** Relative to `baseURL`. */
    readonly path: string,
  ) {
    this.pageState = new PageStateComponent(page);
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  async visit(): Promise<void> {
    await this.page.goto(this.path);
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldBeAt(): Promise<void> {
    await expect(this.page).toHaveURL(new RegExp(`${escapeRegExp(this.path)}$`));
  }

  /** The page is ready to use; each page says what that means. */
  abstract shouldBeLoaded(): Promise<void>;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
