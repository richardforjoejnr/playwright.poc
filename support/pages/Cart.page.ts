import type { Page } from '@playwright/test';

import CartListComponent from '../components/CartList.component';
import SignedInPage from './SignedIn.page';

/** The cart, before checkout. */
export default class CartPage extends SignedInPage {
  readonly items: CartListComponent;

  constructor(page: Page) {
    super(page, '/cart.html');
    this.items = new CartListComponent(page);
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldBeLoaded(): Promise<void> {
    await this.shouldBeAt();
    await this.header.shouldHaveTitle('Your Cart');
  }

  /** On the cart page, holding exactly these products. */
  async shouldContain(names: string[]): Promise<void> {
    await this.shouldBeLoaded();
    await this.items.shouldContain(names);
  }
}
