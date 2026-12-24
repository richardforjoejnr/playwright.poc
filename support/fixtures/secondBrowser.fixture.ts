import { test as base, type Page } from '@playwright/test';

import type { Role } from '../auth/roles';
import { storageStatePath } from '../auth/session';
import { type Pages, pagesFor } from './pageManager';
import { prepareTestPage } from './pageSetup.fixture';

export type SecondBrowser = Pages & { page: Page };

export interface SecondBrowserFactory {
  /** A browser context of its own, signed in as `role` or signed out, closed after the test. */
  open(options?: { role?: Role }): Promise<SecondBrowser>;
}

/**
 * `secondBrowser`: extra, fully isolated browser contexts for journeys that need two people or two devices at once,
 * e.g. one user acting while another watches the result. They share no storage with the test's `page` and get the
 * same page setup.
 *
 * @example
 * const visual = await secondBrowser.open({ role: 'visual' });
 * await visual.inventoryPage.visit();
 */
export const secondBrowserFixture = base.extend<{ secondBrowser: SecondBrowserFactory }>({
  secondBrowser: async ({ browser, baseURL }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use({
      async open({ role } = {}) {
        const context = await browser.newContext({
          ...(baseURL ? { baseURL } : {}),
          // Inside a test, browser.newContext() inherits the project's `use` options, saved session included.
          storageState: role ? storageStatePath(role) : { cookies: [], origins: [] },
        });
        contexts.push(context);
        const page = await context.newPage();
        await prepareTestPage(page);
        return { page, ...pagesFor(page) };
      },
    });
    await Promise.all(contexts.map(context => context.close()));
  },
});
