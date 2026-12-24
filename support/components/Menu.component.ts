import type { Locator } from '@playwright/test';

import BaseComponent from './Base.component';

/** The side menu. Open it from the header (`HeaderComponent.openMenu`); the page object combines the two. */
export default class MenuComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.locator('.bm-menu-wrap');
  }

  // The links are always in the DOM; `.visible()` (1.63) only matches them once the menu is open.
  get logoutLink(): Locator {
    return this.page.getByTestId('logout-sidebar-link').visible();
  }

  get resetAppStateLink(): Locator {
    return this.page.getByTestId('reset-sidebar-link').visible();
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  async logout(): Promise<void> {
    await this.logoutLink.click();
  }

  async resetAppState(): Promise<void> {
    await this.resetAppStateLink.click();
  }
}
