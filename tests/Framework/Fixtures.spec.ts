import { expect, test } from '../../support/fixtures';

/**
 * The framework's own fixtures, checked in a real browser: if a refactor breaks how they merge, these fail first.
 * The "user" here is a test author, so the language is the framework's.
 */
test.describe('Framework fixtures', { tag: '@framework' }, () => {
  test.describe('Every page is prepared for testing before it loads', () => {
    test('the page knows it is under test', async ({ inventoryPage }) => {
      // Arrange: the pageSetup fixture, on every page

      // Act
      await inventoryPage.visit();

      // Assert
      await inventoryPage.pageState.shouldBeMarkedAsUnderTest();
    });

    test('animations are switched off', async ({ inventoryPage }) => {
      // Arrange: the noAnimations fixture, on every page

      // Act
      await inventoryPage.visit();

      // Assert
      await inventoryPage.pageState.shouldHaveAnimationsDisabled();
    });

    test('Google Analytics cannot be reached', async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.visit();

      // Act + Assert: the request is attempted and must be blocked
      await inventoryPage.pageState.shouldBlock('https://www.google-analytics.com/collect');
    });
  });

  test.describe('Feature flags are set before the app starts', () => {
    test('the app starts with newCheckout on and the dark theme', async ({ featureFlags, inventoryPage }) => {
      // Arrange
      await featureFlags.set({ newCheckout: true, theme: 'dark' });

      // Act
      await inventoryPage.visit();

      // Assert
      await inventoryPage.pageState.shouldHaveFeatureFlags({ newCheckout: true, theme: 'dark' });
    });
  });

  test.describe('Cookie consent is only stored when a test asks for it', () => {
    test('without a consent setting, no consent is stored', async ({ inventoryPage }) => {
      // Arrange: no consentStorage option

      // Act
      await inventoryPage.visit();

      // Assert
      await inventoryPage.pageState.shouldNotHaveInLocalStorage('consent');
    });

    test.describe('with analytics consent declined', () => {
      test.use({ consentStorage: { key: 'consent', value: { analytics: false } } });

      test('the app finds the declined consent already stored', async ({ inventoryPage }) => {
        // Arrange: consentStorage declines analytics (test.use above)

        // Act
        await inventoryPage.visit();

        // Assert
        await inventoryPage.pageState.shouldHaveInLocalStorage('consent', { analytics: false });
      });
    });
  });

  test.describe('The page clock can be set', () => {
    test('with the clock set to 1 January 2030, the page thinks it is 2030', async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.pageState.freezeClockAt('2030-01-01T09:00:00Z');

      // Act
      await inventoryPage.visit();

      // Assert
      await inventoryPage.pageState.shouldBeInYear(2030);
    });
  });

  test.describe('Test data is cleaned up after each test', () => {
    test('an order created through testData is queued for clean-up', async ({ testData }) => {
      // Arrange
      const createOrder = () => ({ id: 'order-1' });
      const deleteOrder = () => undefined;

      // Act
      const order = await testData.create(createOrder, deleteOrder, 'order');

      // Assert
      expect(order.id).toBe('order-1');
      expect(testData.pending).toBe(1);
    });
  });
});
