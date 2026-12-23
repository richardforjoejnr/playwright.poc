import { expect, test } from '../../support/fixtures';

test.describe('Inventory @inventory', () => {
  test.beforeEach(async ({ inventoryPage }) => {
    await inventoryPage.visit();
    await inventoryPage.shouldBeLoaded();
  });

  test('lists six products @smoke', async ({ inventoryPage }) => {
    await expect(inventoryPage.items).toHaveCount(6);
  });

  test('sorts by price, low to high and high to low @regression', async ({ inventoryPage }) => {
    await inventoryPage.sortBy('lohi');
    const ascending = await inventoryPage.prices();
    expect(ascending).toEqual([...ascending].sort((a, b) => a - b));

    await inventoryPage.sortBy('hilo');
    const descending = await inventoryPage.prices();
    expect(descending).toEqual([...descending].sort((a, b) => b - a));
  });

  test('sorts by name, Z to A @regression', async ({ inventoryPage }) => {
    await inventoryPage.sortBy('za');
    const names = await inventoryPage.itemNames.allTextContents();
    expect(names).toEqual([...names].sort().reverse());
  });
});

test.describe('Cart @cart', () => {
  // Each test's context starts from the saved session, so carts never leak between tests.
  test('adds and removes products @smoke', async ({ inventoryPage, cartPage }) => {
    await inventoryPage.visit();
    await inventoryPage.addToCart('Sauce Labs Backpack');
    await inventoryPage.addToCart('Sauce Labs Bike Light');
    await inventoryPage.shouldHaveCartCount(2);

    await inventoryPage.removeFromCart('Sauce Labs Bike Light');
    await inventoryPage.shouldHaveCartCount(1);

    await inventoryPage.goToCart();
    await cartPage.shouldContain(['Sauce Labs Backpack']);
  });
});
