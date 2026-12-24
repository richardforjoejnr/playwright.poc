import { test } from '../../support/fixtures';

test.describe('Shopping in two browsers at once', { tag: '@multi-user' }, () => {
  test.describe('Each shopper has their own cart', () => {
    test("a backpack one shopper adds does not appear in another shopper's cart", { tag: '@regression' }, async ({
      inventoryPage,
      secondBrowser,
    }) => {
      // Arrange
      const otherShopper = await secondBrowser.open({ role: 'visual' });
      await inventoryPage.visit();
      await inventoryPage.products.addToCart('Sauce Labs Backpack');
      await inventoryPage.header.shouldHaveCartCount(1);

      // Act
      await otherShopper.inventoryPage.visit();

      // Assert
      await otherShopper.inventoryPage.header.shouldHaveCartCount(0);
    });
  });

  test.describe('A browser without a session is sent to sign in', () => {
    test('a guest who opens the product list is asked to sign in', { tag: '@regression' }, async ({
      secondBrowser,
    }) => {
      // Arrange
      const guest = await secondBrowser.open();

      // Act
      await guest.inventoryPage.visit();

      // Assert
      await guest.loginPage.shouldShowError(/when you are logged in/);
    });
  });
});
