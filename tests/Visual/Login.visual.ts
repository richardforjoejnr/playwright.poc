import { expect, test } from '../../support/fixtures';

/**
 * Visual checks, stored as lossless WebP. Baselines are per OS: create or refresh them with
 * `npx playwright test --project=visual --update-snapshots` on the platform that will compare them (CI uses Linux).
 */
test.describe('Visual @visual', () => {
  test.use({ role: null });

  test('login form', async ({ loginPage }) => {
    await loginPage.visit();
    await loginPage.shouldBeLoaded();
    await expect(loginPage.loginForm).toHaveScreenshot('login-form.webp');
  });

  test('inventory header', async ({ page, inventoryPage, loginPage }) => {
    await loginPage.visit();
    await loginPage.login({ username: 'standard_user', password: 'secret_sauce' });
    await inventoryPage.shouldBeLoaded();
    // Product images can change; compare the header only, masking the cart badge.
    await expect(page.getByTestId('primary-header')).toHaveScreenshot('inventory-header.webp', {
      mask: [inventoryPage.shoppingCartBadge],
    });
  });
});
