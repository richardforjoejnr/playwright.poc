import { test as base } from '@playwright/test';

export const PAGE_ERRORS_ATTACHMENT = 'browser-page-errors';

/**
 * Captures uncaught browser page errors and attaches them, with stacks, to the report, and annotates each distinct
 * message. It deliberately does not fail the test: a zero-tolerance assertion turns every third-party or transient
 * script error into a suite-wide flake. Tests fail on their own assertions, with these errors attached for triage,
 * and the browserErrors reporter collates them across the run.
 */
export const logger = base.extend({
  page: async ({ page }, use, testInfo) => {
    const errors: Error[] = [];
    const onPageError = (error: Error) => errors.push(error);
    page.on('pageerror', onPageError);
    await use(page);
    page.off('pageerror', onPageError);
    if (!errors.length) return;

    await testInfo.attach(PAGE_ERRORS_ATTACHMENT, {
      body: errors.map(e => e.stack ?? e.message).join('\n\n'),
      contentType: 'text/plain',
    });
    const seen = new Set<string>();
    for (const error of errors) {
      const message = (error.message || String(error)).split('\n')[0]?.trim();
      if (message && !seen.has(message)) {
        seen.add(message);
        testInfo.annotations.push({ type: 'browser-page-error', description: message });
      }
    }
  },
});
