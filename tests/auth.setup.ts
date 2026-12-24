import { ALL_ROLES, ROLES, SESSION_COOKIE } from '../support/auth/roles';
import { isStorageStateFresh, readStorageState, storageStatePath } from '../support/auth/session';
import { test as setup } from '../support/fixtures';

setup.use({ role: null });

/**
 * Signs in once per role and saves the session to `.auth/<role>.json`; every other test starts from it (see the
 * `role` option). A saved session that is still fresh is reused, so local re-runs skip the login UI entirely.
 */
for (const role of ALL_ROLES) {
  setup(`save a signed-in session for the ${role} shopper`, async ({ loginPage, inventoryPage }) => {
    // Arrange
    const sessionFile = storageStatePath(role);
    const saved = readStorageState(sessionFile);
    setup.skip(
      saved !== undefined && isStorageStateFresh(saved, { sessionCookie: SESSION_COOKIE }),
      'session still fresh',
    );
    await loginPage.visit();

    // Act: sign in, wait until the shopper is in the store, then save the session
    await loginPage.login(ROLES[role]());
    await inventoryPage.shouldBeLoaded();
    await inventoryPage.pageState.saveSession(sessionFile);

    // Assert: what was saved is a signed-in session later tests can reuse
    const session = readStorageState(sessionFile);
    setup
      .expect(session && isStorageStateFresh(session, { sessionCookie: SESSION_COOKIE }), 'saved session is fresh')
      .toBe(true);
  });
}
