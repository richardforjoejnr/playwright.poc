import { test as base, type Page } from '@playwright/test';

/**
 * Third-party requests that slow tests down or fail them for reasons outside the app under test: analytics, tag
 * managers, error trackers. Override per project or file with `test.use({ blockedUrls: /…/ })`, or `null` for none.
 */
export const DEFAULT_BLOCKED_URLS =
  /google-analytics\.com|googletagmanager\.com|doubleclick\.net|backtrace\.io|hotjar\.com|segment\.(io|com)|sentry\.io/;

/** A localStorage entry seeded before the app loads, e.g. an already-given cookie-consent choice. */
export interface SeededStorage {
  key: string;
  value: unknown;
}

export interface PageOptions {
  blockedUrls: RegExp | null;
  /** When set, written to localStorage before any page script runs, unless the key already exists. */
  consentStorage: SeededStorage | null;
}

/**
 * The setup every test page gets: a `window.Playwright` marker, an optional consent choice already made (so a banner
 * doesn't cover the page) and noisy third-party requests blocked. The `page` fixture applies it; apply it to any
 * extra page a test opens in a context of its own (see the `secondBrowser` fixture).
 */
export async function prepareTestPage(
  page: Page,
  { blockedUrls = DEFAULT_BLOCKED_URLS, consentStorage = null }: Partial<PageOptions> = {},
): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { Playwright: boolean }).Playwright = true;
  });

  if (consentStorage) {
    await page.addInitScript(({ key, value }) => {
      try {
        if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Storage can be unavailable on about:blank and opaque origins; the app will simply show its banner.
      }
    }, consentStorage);
  }

  if (blockedUrls) await page.route(blockedUrls, route => route.abort('blockedbyclient'));
}

export const pageSetupFixture = base.extend<PageOptions>({
  blockedUrls: [DEFAULT_BLOCKED_URLS, { option: true }],
  consentStorage: [null, { option: true }],

  page: async ({ page, blockedUrls, consentStorage }, use) => {
    await prepareTestPage(page, { blockedUrls, consentStorage });
    await use(page);
  },
});
