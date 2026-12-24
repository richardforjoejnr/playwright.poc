import type { Page } from '@playwright/test';

import ProductListComponent from '../components/ProductList.component';
import SignedInPage from './SignedIn.page';

export type { SortOrder } from '../components/ProductList.component';

/** The product list, shown after sign-in. */
export default class InventoryPage extends SignedInPage {
  readonly products: ProductListComponent;

  constructor(page: Page) {
    super(page, '/inventory.html');
    this.products = new ProductListComponent(page);
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldBeLoaded(): Promise<void> {
    await this.shouldBeAt();
    await this.header.shouldHaveTitle('Products');
    await this.products.shouldShowProducts();
  }
}
