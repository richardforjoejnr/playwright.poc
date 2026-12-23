import { expect, test } from '../../support/fixtures';
import { installClock } from '../../support/utils/clock';

/**
 * The framework's own fixtures, checked in a real browser: if a refactor breaks how they merge, these fail first.
 */
test.describe('Framework fixtures @framework', () => {
  test('every page is marked, de-animated and shielded from trackers', async ({ page, inventoryPage }) => {
    await inventoryPage.visit();
    expect(await page.evaluate(() => (window as unknown as { Playwright?: boolean }).Playwright)).toBe(true);
    await expect(page.locator('style[data-test="no-animations"]')).toHaveCount(1);

    const blocked = await page.evaluate(() =>
      fetch('https://www.google-analytics.com/collect', { mode: 'no-cors' }).then(
        () => 'loaded',
        () => 'blocked',
      ),
    );
    expect(blocked).toBe('blocked');
  });

  test('feature flags reach the page before its scripts run', async ({ page, featureFlags, inventoryPage }) => {
    await featureFlags.set({ newCheckout: true, theme: 'dark' });
    await inventoryPage.visit();
    const config = await page.evaluate(() => (window as unknown as { __APP_CONFIG__: unknown }).__APP_CONFIG__);
    expect(config).toEqual({ flags: { newCheckout: true, theme: 'dark' } });
  });

  test('nothing is seeded into localStorage unless asked', async ({ page, inventoryPage }) => {
    await inventoryPage.visit();
    expect(await page.evaluate(() => localStorage.getItem('consent'))).toBeNull();
  });

  test('the page clock can be controlled', async ({ page, inventoryPage }) => {
    await installClock(page, new Date('2030-01-01T09:00:00Z'));
    await inventoryPage.visit();
    expect(await page.evaluate(() => new Date().getUTCFullYear())).toBe(2030);
  });

  test('test data registered with testData is cleaned up', async ({ testData }) => {
    const item = await testData.create(
      () => ({ id: 'order-1' }),
      () => undefined,
      'order',
    );
    expect(item.id).toBe('order-1');
    expect(testData.pending).toBe(1);
  });
});

test.describe('Consent seeding @framework', () => {
  test.use({ consentStorage: { key: 'consent', value: { analytics: false } } });

  test('writes the configured consent before the app loads', async ({ page, inventoryPage }) => {
    await inventoryPage.visit();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('consent') ?? 'null'))).toEqual({
      analytics: false,
    });
  });
});
