import { expect, type Locator } from '@playwright/test';

import BaseComponent from './Base.component';

/** The products in the cart. */
export default class CartListComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.getByTestId('cart-list');
  }

  get productNames(): Locator {
    return this.root.getByTestId('inventory-item-name');
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  /** Exactly these products, in this order. */
  async shouldContain(names: string[]): Promise<void> {
    await expect(this.productNames).toHaveText(names);
  }
}
