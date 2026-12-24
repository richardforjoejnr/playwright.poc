import { test } from '../../support/fixtures';

/** Generous budgets that catch regressions, not jitter. */
const BUDGET_MS = { domContentLoaded: 3_000, load: 6_000 };

/**
 * A timing check only means something when the machine isn't busy with other tests, so it takes the built-in
 * `-exclusive-` lock (1.65): no other test runs while it does, and everything else stays parallel.
 */
test.describe('Page speed', { tag: '@performance' }, () => {
  test.describe('The product list loads within its budget', () => {
    test('the product list is usable within 3 s and fully loaded within 6 s', {
      lock: '-exclusive-',
      tag: '@regression',
    }, async ({ inventoryPage }) => {
      // Arrange: a signed-in shopper, and no other test running (the -exclusive- lock)

      // Act
      await inventoryPage.visit();
      await inventoryPage.shouldBeLoaded();

      // Assert
      await inventoryPage.pageState.shouldLoadWithin(BUDGET_MS);
    });
  });
});
