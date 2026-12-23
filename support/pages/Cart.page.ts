import { expect, type Locator, type Page } from '@playwright/test';

import BasePage from './Base.page';

export default class CartPage extends BasePage {
  constructor(page: Page) {
    super(page, '/cart.html');
  }

  get itemNames(): Locator {
    return this.page.getByTestId('inventory-item-name');
  }

  get checkoutButton(): Locator {
    return this.page.getByRole('button', { name: 'Checkout' });
  }

  async shouldContain(names: string[]): Promise<void> {
    await this.shouldBeAt();
    await expect(this.pageTitle).toHaveText('Your Cart');
    await expect(this.itemNames).toHaveText(names);
  }
}
