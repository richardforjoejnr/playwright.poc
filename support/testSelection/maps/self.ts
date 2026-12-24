import type { RepoSelectionMap } from '../types';

/**
 * This repo's own changes → the area tags whose tests they can affect.
 *
 * Rules are matched top to bottom and the first match wins. A file no rule matches runs the full suite, so shared code
 * (fixtures, config, workflows) is left unmatched on purpose: changing it runs everything.
 */
export const selfMap: RepoSelectionMap = {
  repo: 'playwright.poc',
  rules: [
    {
      name: 'docs and housekeeping',
      paths: ['**/*.md', 'docs/**', 'LICENSE', '.vscode/**', '.github/ISSUE_TEMPLATE/**', '.github/dependabot.yml'],
      run: 'ignore',
    },
    {
      name: 'unit tests and their tooling',
      paths: ['**/*.test.ts', 'vitest.config.mts', 'stryker.config.*'],
      run: 'ignore',
    },
    {
      // Listed for clarity: unmatched files already run everything. Shared page parts (header, menu, footer,
      // pageState, the base classes) are on every page, so they run everything too.
      name: 'framework core',
      paths: [
        'playwright.config.ts',
        'config/**',
        'support/fixtures/**',
        'support/auth/**',
        'support/pages/Base.page.ts',
        'support/pages/SignedIn.page.ts',
        'support/components/Base.component.ts',
        'support/components/Header.component.ts',
        'support/components/Menu.component.ts',
        'support/components/Footer.component.ts',
        'support/components/PageState.component.ts',
        'support/components/index.ts',
        'package*.json',
      ],
      run: 'full',
    },
    {
      name: 'on-demand projects (visual, demo), not part of the default run',
      paths: ['tests/Visual/**', 'tests/Demo/**'],
      run: 'ignore',
    },
    { name: 'performance', paths: ['tests/Performance/**'], tags: ['@performance'] },
    {
      name: 'login',
      paths: ['support/pages/Login.page.ts', 'support/components/LoginForm.component.ts', 'tests/Login/**'],
      tags: ['@login'],
    },
    {
      name: 'inventory',
      paths: ['support/pages/Inventory.page.ts', 'support/components/ProductList.component.ts', 'tests/Inventory/**'],
      tags: ['@inventory', '@cart'],
    },
    {
      name: 'cart',
      paths: ['support/pages/Cart.page.ts', 'support/components/CartList.component.ts'],
      tags: ['@cart'],
    },
    {
      name: 'email',
      paths: ['support/helper/utils/email/**', 'support/fixtures/mailbox.fixture.ts', 'tests/Email/**'],
      tags: ['@email'],
    },
    {
      name: 'multi-user',
      paths: ['support/fixtures/secondBrowser.fixture.ts', 'tests/MultiUser/**'],
      tags: ['@multi-user'],
    },
  ],
};
