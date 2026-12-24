import { test } from '../../support/fixtures';

test.describe('Browsing products', { tag: '@inventory' }, () => {
  test.describe('The catalogue shows every product', () => {
    test('a shopper sees all six products', { tag: '@smoke' }, async ({ inventoryPage }) => {
      // Arrange: a signed-in shopper (the default role)

      // Act
      await inventoryPage.visit();

      // Assert
      await inventoryPage.products.shouldHaveProductCount(6);
    });
  });

  test.describe('Products can be sorted by price', () => {
    test('low to high puts the $7.99 Onesie first', { tag: '@regression' }, async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.visit();

      // Act
      await inventoryPage.products.sortBy('lohi');

      // Assert
      await inventoryPage.products.shouldListFirst('Sauce Labs Onesie');
      await inventoryPage.products.shouldBeOrderedByPrice('low to high');
    });

    test('high to low puts the $49.99 Fleece Jacket first', { tag: '@regression' }, async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.visit();

      // Act
      await inventoryPage.products.sortBy('hilo');

      // Assert
      await inventoryPage.products.shouldListFirst('Sauce Labs Fleece Jacket');
      await inventoryPage.products.shouldBeOrderedByPrice('high to low');
    });
  });

  test.describe('Products can be sorted by name', () => {
    test('Z to A puts the Test.allTheThings() T-Shirt first', { tag: '@regression' }, async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.visit();

      // Act
      await inventoryPage.products.sortBy('za');

      // Assert
      await inventoryPage.products.shouldListFirst('Test.allTheThings() T-Shirt (Red)');
      await inventoryPage.products.shouldBeOrderedByName('Z to A');
    });
  });
});

// Each test's context starts from the saved session, so carts never leak between tests.
test.describe('Shopping cart', { tag: '@cart' }, () => {
  test.describe('The cart badge counts the products in the cart', () => {
    test('adding a backpack and a bike light shows 2', { tag: '@smoke' }, async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.visit();

      // Act
      await inventoryPage.products.addToCart('Sauce Labs Backpack');
      await inventoryPage.products.addToCart('Sauce Labs Bike Light');

      // Assert
      await inventoryPage.header.shouldHaveCartCount(2);
    });

    test('removing the bike light again leaves 1', { tag: '@regression' }, async ({ inventoryPage }) => {
      // Arrange
      await inventoryPage.visit();
      await inventoryPage.products.addToCart('Sauce Labs Backpack');
      await inventoryPage.products.addToCart('Sauce Labs Bike Light');

      // Act
      await inventoryPage.products.removeFromCart('Sauce Labs Bike Light');

      // Assert
      await inventoryPage.header.shouldHaveCartCount(1);
    });
  });

  test.describe('The cart holds exactly what the shopper added', () => {
    test('a backpack added from the catalogue is the only product in the cart', { tag: '@smoke' }, async ({
      inventoryPage,
      cartPage,
    }) => {
      // Arrange
      await inventoryPage.visit();
      await inventoryPage.products.addToCart('Sauce Labs Backpack');

      // Act
      await inventoryPage.goToCart();

      // Assert
      await cartPage.shouldContain(['Sauce Labs Backpack']);
    });
  });
});
