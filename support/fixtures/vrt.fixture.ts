import { test as base, type Locator, type Page } from '@playwright/test';
import { PlaywrightVisualRegressionTracker } from '@visual-regression-tracker/agent-playwright';
import type {
  ElementHandleTrackOptions,
  PageTrackOptions,
} from '@visual-regression-tracker/agent-playwright/dist/playwright.interfaces';

import { loadRunSettings } from '../visual/vrtBuild';
import type { VrtSettings } from '../visual/vrtConfig';

type TrackResult = Awaited<ReturnType<PlaywrightVisualRegressionTracker['trackPage']>>;

export interface Vrt {
  /** Screenshot the page and compare it with the baseline of the same name on the VRT server. */
  trackPage(name: string, options?: PageTrackOptions): Promise<TrackResult>;
  /** Screenshot one element. Masking and ignore areas keep changing content (prices, dates) out of the comparison. */
  trackLocator(locator: Locator, name: string, options?: ElementHandleTrackOptions): Promise<TrackResult>;
}

/** What VRT tells baselines of the same name apart by, besides the browser and viewport it records itself. */
function agentFor(page: Page) {
  const width = page.viewportSize()?.width ?? 0;
  return { os: process.platform, device: width > 0 && width < 768 ? 'mobile' : 'desktop' };
}

/**
 * `vrt`: visual comparisons against a Visual Regression Tracker server (baselines, per-branch history and a review
 * UI live there, not in git). A test that asks for it is skipped where no server is configured (VRT_APIURL /
 * VRT_APIKEY, or `npm run vrt:up`).
 *
 * Every worker joins the run's one build (`vrtTracker`, worker-scoped); the `vrt-build-finish` project closes it.
 * Each comparison is a step in the report, and its VRT link is added to the test's annotations.
 *
 * @example
 * await vrt.trackPage('Inventory');
 * await vrt.trackLocator(inventoryPage.header, 'Inventory header', { diffTollerancePercent: 0.5 });
 */
export const vrtFixture = base.extend<
  { vrt: Vrt },
  { vrtSettings: VrtSettings; vrtTracker: PlaywrightVisualRegressionTracker | undefined }
>({
  vrtSettings: [async ({}, use) => use(loadRunSettings()), { scope: 'worker' }],

  vrtTracker: [
    async ({ vrtSettings, browserName }, use) => {
      if (!vrtSettings.enabled) return use(undefined);
      const tracker = new PlaywrightVisualRegressionTracker(browserName, vrtSettings.config);
      // Joins the build with this run's ciBuildId (the server finds or creates it), so workers and shards share one
      await tracker.start();
      await use(tracker);
    },
    { scope: 'worker' },
  ],

  vrt: async ({ vrtSettings, vrtTracker, page }, use, testInfo) => {
    testInfo.skip(!vrtSettings.enabled, vrtSettings.enabled ? '' : vrtSettings.reason);
    if (!vrtTracker) return;

    const record = (name: string, result: TrackResult) => {
      const { status, url, diffPercent } = result.testRunResponse;
      testInfo.annotations.push({
        type: 'vrt',
        description: `${name}: ${status}${diffPercent ? ` (${diffPercent.toFixed(2)}% diff)` : ''} ${url}`,
      });
      return result;
    };

    await use({
      trackPage: (name, options = {}) =>
        base.step(
          `VRT: ${name}`,
          async () => record(name, await vrtTracker.trackPage(page, name, { agent: agentFor(page), ...options })),
          { box: true, subtitle: 'page', params: { name } },
        ),
      trackLocator: (locator, name, options = {}) =>
        base.step(
          `VRT: ${name}`,
          async () =>
            record(name, await vrtTracker.trackElementHandle(locator, name, { agent: agentFor(page), ...options })),
          { box: true, subtitle: locator.toString(), params: { name } },
        ),
    });
  },
});
