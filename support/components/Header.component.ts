import { expect, type Locator } from '@playwright/test';

import BaseComponent from './Base.component';

/** The header on every signed-in page: page title, menu button and cart. */
export default class HeaderComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.getByTestId('primary-header');
  }

  get title(): Locator {
    return this.page.getByTestId('title');
  }

  get menuButton(): Locator {
    return this.root.getByRole('button', { name: 'Open Menu' });
  }

  get cartLink(): Locator {
    return this.root.getByTestId('shopping-cart-link');
  }

  /** Changes with the cart: mask it in visual checks. */
  get cartBadge(): Locator {
    return this.root.getByTestId('shopping-cart-badge');
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  async openMenu(): Promise<void> {
    await this.menuButton.click();
  }

  async openCart(): Promise<void> {
    await this.cartLink.click();
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldHaveTitle(title: string): Promise<void> {
    await expect(this.title).toHaveText(title);
  }

  /** @param count 0 means no badge at all */
  async shouldHaveCartCount(count: number): Promise<void> {
    if (count === 0) await expect(this.cartBadge).toBeHidden();
    else await expect(this.cartBadge).toHaveText(String(count));
  }
}
