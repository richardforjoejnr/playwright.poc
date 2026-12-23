import { test } from '../../support/fixtures';

test.describe('Two users at once @multi-user', () => {
  test('carts are isolated between users @regression', async ({ inventoryPage, secondBrowser }) => {
    const visual = await secondBrowser.open({ role: 'visual' });

    await inventoryPage.visit();
    await inventoryPage.addToCart('Sauce Labs Backpack');
    await inventoryPage.shouldHaveCartCount(1);

    await visual.inventoryPage.visit();
    await visual.inventoryPage.shouldBeLoaded();
    await visual.inventoryPage.shouldHaveCartCount(0);
  });

  test('a signed-out browser is sent to the login page @regression', async ({ secondBrowser }) => {
    const guest = await secondBrowser.open();
    await guest.page.goto('/inventory.html');
    await guest.loginPage.shouldShowError(/when you are logged in/);
  });
});
