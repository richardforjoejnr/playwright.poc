import { test } from '../../support/fixtures';

/** A short journey recorded as a demo video: `npx playwright test --project=demo`, then open the HTML report. */
test('a shopper adds two products and opens the cart @demo', async ({ inventoryPage, cartPage }) => {
  await inventoryPage.visit();
  await inventoryPage.sortBy('lohi');
  await inventoryPage.addToCart('Sauce Labs Onesie');
  await inventoryPage.addToCart('Sauce Labs Bike Light');
  await inventoryPage.goToCart();
  await cartPage.shouldContain(['Sauce Labs Onesie', 'Sauce Labs Bike Light']);
});
