import { expect, type Locator, test } from '@playwright/test';

import BaseComponent from './Base.component';

export type SortOrder = 'az' | 'za' | 'lohi' | 'hilo';

/** The product grid with its sort control. */
export default class ProductListComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.getByTestId('inventory-container');
  }

  get sortSelect(): Locator {
    return this.page.getByTestId('product-sort-container');
  }

  get products(): Locator {
    return this.root.getByTestId('inventory-item');
  }

  get productNames(): Locator {
    return this.root.getByTestId('inventory-item-name');
  }

  get productPrices(): Locator {
    return this.root.getByTestId('inventory-item-price');
  }

  /** One product's card, by its exact name. */
  product(name: string): Locator {
    return this.products.filter({ has: this.page.getByTestId('inventory-item-name').getByText(name, { exact: true }) });
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  async addToCart(name: string): Promise<void> {
    await test.step('Add to cart', () => this.product(name).getByRole('button', { name: 'Add to cart' }).click(), {
      subtitle: name,
      params: { product: name },
    });
  }

  async removeFromCart(name: string): Promise<void> {
    await test.step('Remove from cart', () => this.product(name).getByRole('button', { name: 'Remove' }).click(), {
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

  /** The product names in the order shown. */
  async names(): Promise<string[]> {
    return this.productNames.allTextContents();
  }

  /** The prices in the order shown, as numbers. */
  async prices(): Promise<number[]> {
    return (await this.productPrices.allTextContents()).map(text => Number(text.replace(/[^0-9.]/g, '')));
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  async shouldShowProducts(): Promise<void> {
    await expect(this.products.first()).toBeVisible();
  }

  async shouldHaveProductCount(count: number): Promise<void> {
    await expect(this.products).toHaveCount(count);
  }

  /** `name` is the first product shown. */
  async shouldListFirst(name: string): Promise<void> {
    await expect(this.productNames.first()).toHaveText(name);
  }

  /** Every product's price is in this order (equal prices in any order). */
  async shouldBeOrderedByPrice(direction: 'low to high' | 'high to low'): Promise<void> {
    const prices = await this.prices();
    const expected = [...prices].sort((a, b) => (direction === 'low to high' ? a - b : b - a));
    expect(prices, `prices ${direction}`).toEqual(expected);
  }

  /** Every product's name is in this order. */
  async shouldBeOrderedByName(direction: 'A to Z' | 'Z to A'): Promise<void> {
    const names = await this.names();
    const expected = [...names].sort((a, b) => (direction === 'A to Z' ? a.localeCompare(b) : b.localeCompare(a)));
    expect(names, `names ${direction}`).toEqual(expected);
  }
}
