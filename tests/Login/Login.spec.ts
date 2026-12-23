import { ROLES } from '../../support/auth/roles';
import { test } from '../../support/fixtures';

const password = ROLES.standard().password;

test.use({ role: null });

test.describe('Login @login', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.visit();
    await loginPage.shouldBeLoaded();
  });

  test('standard user signs in and out @smoke', async ({ loginPage, inventoryPage }) => {
    await loginPage.login(ROLES.standard());
    await inventoryPage.shouldBeLoaded();

    await inventoryPage.logout();
    await loginPage.shouldBeLoaded();
  });

  test('locked-out user sees why they cannot sign in @regression', async ({ loginPage }) => {
    await loginPage.login({ username: 'locked_out_user', password });
    await loginPage.shouldShowError('Sorry, this user has been locked out.');
  });

  test('a wrong password is refused @regression', async ({ loginPage }) => {
    await loginPage.login({ username: 'standard_user', password: 'not-the-password' });
    await loginPage.shouldShowError('Username and password do not match any user in this service');
  });

  test('the inventory needs a session @regression', async ({ page, loginPage }) => {
    await page.goto('/inventory.html');
    await loginPage.shouldShowError("You can only access '/inventory.html' when you are logged in.");
  });

  for (const username of ['problem_user', 'performance_glitch_user', 'error_user', 'visual_user']) {
    test(`${username} can sign in @regression`, async ({ loginPage, inventoryPage }) => {
      await loginPage.login({ username, password });
      await inventoryPage.shouldBeLoaded();
    });
  }
});
