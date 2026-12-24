import { ROLES } from '../../support/auth/roles';
import { test } from '../../support/fixtures';

const password = ROLES.standard().password;

test.describe('Signing in', { tag: '@login' }, () => {
  test.use({ role: null });

  test.beforeEach(async ({ loginPage }) => {
    await loginPage.visit();
    await loginPage.shouldBeLoaded();
  });

  test.describe('Only a known username with its password gets in', () => {
    test('a shopper signs in with their username and password', { tag: '@smoke' }, async ({
      loginPage,
      inventoryPage,
    }) => {
      await loginPage.login(ROLES.standard());

      await inventoryPage.shouldBeLoaded();
    });

    test('a shopper who types the wrong password is refused', { tag: '@regression' }, async ({ loginPage }) => {
      await loginPage.login({ username: 'standard_user', password: 'not-the-password' });

      await loginPage.shouldShowError('Username and password do not match any user in this service');
    });
  });

  test.describe('A locked-out account cannot sign in', () => {
    test('locked_out_user is told their account is locked', { tag: '@regression' }, async ({ loginPage }) => {
      await loginPage.login({ username: 'locked_out_user', password });

      await loginPage.shouldShowError('Sorry, this user has been locked out.');
    });
  });

  test.describe('Every other demo account can sign in', () => {
    for (const username of ['problem_user', 'performance_glitch_user', 'error_user', 'visual_user']) {
      test(`${username} signs in`, { tag: '@regression' }, async ({ loginPage, inventoryPage }) => {
        await loginPage.login({ username, password });

        await inventoryPage.shouldBeLoaded();
      });
    }
  });

  test.describe('The store is only open to signed-in shoppers', () => {
    test('a visitor who opens the product list is sent to sign in', { tag: '@regression' }, async ({
      loginPage,
      inventoryPage,
    }) => {
      await inventoryPage.visit();

      await loginPage.shouldShowError("You can only access '/inventory.html' when you are logged in.");
    });
  });
});

test.describe('Signing out', { tag: '@login' }, () => {
  test.describe('Signing out ends the session', () => {
    test('a shopper who signs out is back at the sign-in page', { tag: '@smoke' }, async ({
      inventoryPage,
      loginPage,
    }) => {
      await inventoryPage.visit();

      await inventoryPage.logout();

      await loginPage.shouldBeLoaded();
    });
  });
});
