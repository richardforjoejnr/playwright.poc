import type { Page } from '@playwright/test';

import { test } from '../../../support/fixtures';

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

/** A deliberate visual regression, for demonstrating (and testing) that VRT catches one. */
async function maybeSimulateRegression(page: Page): Promise<void> {
  if (process.env.VRT_DEMO_CHANGE !== '1') return;
  await page.addStyleTag({ content: '.app_logo { color: #e2231a !important; letter-spacing: 4px !important; }' });
}

test.describe('Signed-out visuals @visual @vrt', () => {
  test.use({ role: null });

  test('login page', async ({ page, loginPage, vrt }) => {
    await loginPage.visit();
    await loginPage.shouldBeLoaded();
    await maybeSimulateRegression(page);
    await vrt.trackLocator(loginPage.loginForm, 'Login form');
  });
});

test.describe('Storefront visuals @visual @vrt', () => {
  test('inventory', async ({ page, inventoryPage, vrt }) => {
    await inventoryPage.visit();
    await inventoryPage.shouldBeLoaded();
    await maybeSimulateRegression(page);

    // The header, with the cart badge masked: its count depends on what earlier steps did
    await vrt.trackLocator(page.getByTestId('primary-header'), 'Inventory header', {
      screenshotOptions: { mask: [inventoryPage.shoppingCartBadge] },
    });

    // The whole page, allowing a little anti-aliasing noise, and leaving the footer's year out of the comparison
    const footer = await page.getByTestId('footer').boundingBox();
    await vrt.trackPage('Inventory page', {
      diffTollerancePercent: 0.1,
      screenshotOptions: { fullPage: true, animations: 'disabled' },
      ...(footer && {
        ignoreAreas: [
          {
            x: Math.round(footer.x),
            y: Math.round(footer.y),
            width: Math.round(footer.width),
            height: Math.round(footer.height),
          },
        ],
      }),
    });
  });

  test('cart with one product', async ({ inventoryPage, cartPage, page, vrt }) => {
    await inventoryPage.visit();
    await inventoryPage.addToCart('Sauce Labs Backpack');
    await cartPage.visit();
    await maybeSimulateRegression(page);
    await vrt.trackLocator(page.getByTestId('cart-list'), 'Cart with one product', { customTags: 'cart' });
  });
});
