import { test } from '../../../support/fixtures';
import type BasePage from '../../../support/pages/Base.page';

/**
 * Visual checks against Visual Regression Tracker: baselines live on the VRT server, per branch, and changes are
 * reviewed and approved in its UI instead of by committing new snapshot files.
 *
 *   npm run vrt:up                 # local server (UI on http://localhost:8090)
 *   npm run test:vrt               # first run: every screenshot is "new" and waits for approval
 *   npm run vrt -- approve         # accept them as baselines (or approve in the UI)
 *   npm run test:vrt               # now compares, and fails on a difference
 *
 * VRT_DEMO_CHANGE=1 restyles the page before the screenshots, to see a difference get caught.
 */

/** A deliberate visual regression, for demonstrating (and testing) that VRT catches one. Call before `visit`. */
async function maybeSimulateRegression(page: BasePage): Promise<void> {
  if (process.env.VRT_DEMO_CHANGE !== '1') return;
  await page.pageState.addStylesToEveryPage('.app_logo { color: #e2231a !important; letter-spacing: 4px !important; }');
}

test.describe('Appearance, reviewed in Visual Regression Tracker', { tag: ['@visual', '@vrt'] }, () => {
  test.describe('Signed-out pages look as approved', () => {
    test.use({ role: null });

    test('the sign-in form matches its approved baseline', async ({ loginPage, vrt }) => {
      // Arrange
      await maybeSimulateRegression(loginPage);

      // Act
      await loginPage.visit();
      await loginPage.shouldBeLoaded();

      // Assert
      await vrt.trackLocator(loginPage.form.root, 'Login form');
    });
  });

  test.describe('Signed-in pages look as approved', () => {
    test('the product list and its header match their approved baselines', async ({ inventoryPage, vrt }) => {
      // Arrange
      await maybeSimulateRegression(inventoryPage);

      // Act
      await inventoryPage.visit();
      await inventoryPage.shouldBeLoaded();

      // Assert: the header, with the cart badge masked (its count depends on what earlier steps did)
      await vrt.trackLocator(inventoryPage.header.root, 'Inventory header', {
        screenshotOptions: { mask: [inventoryPage.header.cartBadge] },
      });

      // Assert: the whole page, allowing a little anti-aliasing noise, and leaving the footer's year out
      await vrt.trackPage('Inventory page', {
        diffTollerancePercent: 0.1,
        screenshotOptions: { fullPage: true, animations: 'disabled' },
        ignoreAreas: await inventoryPage.footer.ignoreArea(),
      });
    });

    test('a cart holding a backpack matches its approved baseline', async ({ inventoryPage, cartPage, vrt }) => {
      // Arrange
      await inventoryPage.visit();
      await inventoryPage.products.addToCart('Sauce Labs Backpack');
      await maybeSimulateRegression(cartPage);

      // Act
      await cartPage.visit();

      // Assert
      await vrt.trackLocator(cartPage.items.root, 'Cart with one product', { customTags: 'cart' });
    });
  });
});
