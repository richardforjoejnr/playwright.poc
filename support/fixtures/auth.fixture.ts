import { test as base } from '@playwright/test';

import type { Role } from '../auth/roles';
import { storageStatePath } from '../auth/session';

export interface AuthOptions {
  /** Whose saved session the test starts with; `null` starts signed out. */
  role: Role | null;
}

/**
 * Starts each test signed in as `role` (default `standard`) from the session `tests/auth.setup.ts` saved, so tests
 * never repeat the login UI. Switch per file or describe block:
 *
 * @example test.use({ role: 'problem' });
 * @example test.use({ role: null }); // signed out, e.g. for login tests
 */
export const authFixture = base.extend<AuthOptions>({
  role: ['standard', { option: true }],
  storageState: async ({ role, storageState }, use) => {
    await use(role ? storageStatePath(role) : storageState);
  },
});
