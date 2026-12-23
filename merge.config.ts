import { defineConfig } from '@playwright/test';

import { fullReporters } from './playwright.config';

/**
 * Used by `npx playwright merge-reports --config merge.config.ts blob-report` in CI: turns the shards' blob reports
 * into the same HTML (full and failures-only), CTRF, JUnit and browser-errors outputs an unsharded run writes.
 */
export default defineConfig({
  testDir: './tests',
  reporter: fullReporters().filter(([name]) => name !== 'playwright-qase-reporter'),
});
