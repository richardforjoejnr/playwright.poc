import { expect, type Locator, type Page, test } from '@playwright/test';

import BasePage from './Base.page';

export type SortOrder = 'az' | 'za' | 'lohi' | 'hilo';

export default class InventoryPage extends BasePage {
  constructor(page: Page) {
    super(page, '/inventory.html');
  }

  get sortSelect(): Locator {
    return this.page.getByTestId('product-sort-container');
  }

  get items(): Locator {
    return this.page.getByTestId('inventory-item');
  }

  get itemNames(): Locator {
    return this.page.getByTestId('inventory-item-name');
  }

  get itemPrices(): Locator {
    return this.page.getByTestId('inventory-item-price');
  }

  item(name: string): Locator {
    return this.items.filter({ has: this.page.getByTestId('inventory-item-name').getByText(name, { exact: true }) });
  }

  async addToCart(name: string): Promise<void> {
    await test.step('Add to cart', () => this.item(name).getByRole('button', { name: 'Add to cart' }).click(), {
      subtitle: name,
      params: { product: name },
    });
  }

  async removeFromCart(name: string): Promise<void> {
    await test.step('Remove from cart', () => this.item(name).getByRole('button', { name: 'Remove' }).click(), {
      subtitle: name,
      params: { product: name },
    });
  }

  async sortBy(order: SortOrder): Promise<void> {
    await test.step('Sort products', () => this.sortSelect.selectOption(order).then(() => undefined), {
      subtitle: order,
      params: { order },
    });
  }

  /** The prices in the order shown, as numbers. */
  async prices(): Promise<number[]> {
    return (await this.itemPrices.allTextContents()).map(text => Number(text.replace(/[^0-9.]/g, '')));
  }

  async shouldBeLoaded(): Promise<void> {
    await this.shouldBeAt();
    await expect(this.pageTitle).toHaveText('Products');
    await expect(this.items.first()).toBeVisible();
  }
}
