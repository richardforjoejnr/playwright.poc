import { test as base, type Page } from '@playwright/test';

import CartPage from '../pages/Cart.page';
import InventoryPage from '../pages/Inventory.page';
import LoginPage from '../pages/Login.page';

export interface Pages {
  loginPage: LoginPage;
  inventoryPage: InventoryPage;
  cartPage: CartPage;
}

/** Every page object for one page, so fixtures like `secondBrowser` can hand out the same set. */
export const pagesFor = (page: Page): Pages => ({
  loginPage: new LoginPage(page),
  inventoryPage: new InventoryPage(page),
  cartPage: new CartPage(page),
});

/** Page objects as fixtures: a test asks for `inventoryPage` instead of constructing it. */
export const pageInstance = base.extend<Pages>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  inventoryPage: async ({ page }, use) => use(new InventoryPage(page)),
  cartPage: async ({ page }, use) => use(new CartPage(page)),
});
