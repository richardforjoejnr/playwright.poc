import { expect, test } from '../../support/fixtures';

/** Generous budgets that catch regressions, not jitter. */
const BUDGET_MS = { domContentLoaded: 3_000, load: 6_000 };

/**
 * A timing check only means something when the machine isn't busy with other tests, so it takes the built-in
 * `-exclusive-` lock (1.65): no other test runs while it does, and everything else stays parallel.
 */
test.describe('Page load @performance', () => {
  test('inventory loads within budget', { lock: '-exclusive-', tag: '@regression' }, async ({
    page,
    inventoryPage,
  }) => {
    await inventoryPage.visit();
    await inventoryPage.shouldBeLoaded();

    const timing = await page.evaluate(() => {
      const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      return entry ? { domContentLoaded: entry.domContentLoadedEventEnd, load: entry.loadEventEnd } : undefined;
    });
    if (!timing) {
      test.skip('This browser reports no navigation timing');
      return;
    }
    test.info().annotations.push({ type: 'timing', description: JSON.stringify(timing) });
    expect.soft(timing.domContentLoaded, 'DOMContentLoaded (ms)').toBeLessThan(BUDGET_MS.domContentLoaded);
    expect.soft(timing.load, 'load (ms)').toBeLessThan(BUDGET_MS.load);
  });
});
