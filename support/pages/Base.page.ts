import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Locators are getters, not field initialisers: since Playwright 1.65 class fields follow `useDefineForClassFields`, so
 * an initialiser such as `readonly button = this.page.getByRole(…)` would run before `page` is assigned.
 *
 * What every page object shares: its path, a `visit`, and the header and menu that appear on every signed-in page.
 * Page objects hold locators and user-level actions; assertions that describe a page's state are named `should…`.
 * Locators prefer roles and test ids (`testIdAttribute` is `data-test`), and every wait is a web-first assertion.
 */
export default abstract class BasePage {
  constructor(
    protected readonly page: Page,
    /** Relative to `baseURL`. */
    readonly path: string,
  ) {}

  get pageTitle(): Locator {
    return this.page.getByTestId('title');
  }

  get shoppingCartLink(): Locator {
    return this.page.getByTestId('shopping-cart-link');
  }

  get shoppingCartBadge(): Locator {
    return this.page.getByTestId('shopping-cart-badge');
  }

  get menuButton(): Locator {
    return this.page.getByRole('button', { name: 'Open Menu' });
  }

  // The menu links are always in the DOM; `.visible()` (1.63) only matches them once the menu is open.
  get logoutLink(): Locator {
    return this.page.getByTestId('logout-sidebar-link').visible();
  }

  get resetAppStateLink(): Locator {
    return this.page.getByTestId('reset-sidebar-link').visible();
  }

  async visit(): Promise<void> {
    await this.page.goto(this.path);
  }

  async openMenu(): Promise<void> {
    await this.menuButton.click();
  }

  async logout(): Promise<void> {
    await this.openMenu();
    await this.logoutLink.click();
  }

  async resetAppState(): Promise<void> {
    await this.openMenu();
    await this.resetAppStateLink.click();
  }

  async goToCart(): Promise<void> {
    await this.shoppingCartLink.click();
  }

  async shouldBeAt(): Promise<void> {
    await expect(this.page).toHaveURL(new RegExp(`${escapeRegExp(this.path)}$`));
  }

  async shouldHaveCartCount(count: number): Promise<void> {
    if (count === 0) await expect(this.shoppingCartBadge).toBeHidden();
    else await expect(this.shoppingCartBadge).toHaveText(String(count));
  }
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
