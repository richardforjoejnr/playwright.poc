import { test } from '../../support/fixtures';

/** A short journey recorded as a demo video: `npx playwright test --project=demo`, then open the HTML report. */
test('a shopper puts the two cheapest products in the cart', { tag: '@demo' }, async ({ inventoryPage, cartPage }) => {
  await inventoryPage.visit();
  await inventoryPage.products.sortBy('lohi');
  await inventoryPage.products.addToCart('Sauce Labs Onesie');
  await inventoryPage.products.addToCart('Sauce Labs Bike Light');

  await inventoryPage.goToCart();

  await cartPage.shouldContain(['Sauce Labs Onesie', 'Sauce Labs Bike Light']);
});
