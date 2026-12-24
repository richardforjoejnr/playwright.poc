import { test } from '../../support/fixtures';

/**
 * Visual checks, stored as lossless WebP. Baselines are per OS: create or refresh them with
 * `npx playwright test --project=visual --update-snapshots` on the platform that will compare them (CI uses Linux).
 */
test.describe('Appearance', { tag: '@visual' }, () => {
  test.describe('Signed-out pages look as approved', () => {
    test.use({ role: null });

    test('the sign-in form matches its approved snapshot', async ({ loginPage }) => {
      await loginPage.visit();
      await loginPage.shouldBeLoaded();

      await loginPage.form.shouldLookLike('login-form.webp');
    });
  });

  test.describe('Signed-in pages look as approved', () => {
    test('the product list header matches its approved snapshot', async ({ inventoryPage }) => {
      await inventoryPage.visit();
      await inventoryPage.shouldBeLoaded();

      // The header only, with the cart badge masked: product images and the cart count change
      await inventoryPage.header.shouldLookLike('inventory-header.webp', { mask: [inventoryPage.header.cartBadge] });
    });
  });
});
