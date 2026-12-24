import { expect, type Locator, test } from '@playwright/test';

import type { FeatureFlags } from '../helper/featureFlags';
import BaseComponent from './Base.component';

export interface LoadBudget {
  /** DOMContentLoaded, in ms from navigation start */
  domContentLoaded: number;
  /** load, in ms from navigation start */
  load: number;
}

/**
 * What the browser knows about the page, beyond what's on screen: globals, storage, network, timing and the clock.
 * Framework and performance tests read these through here, so a spec never reaches into the page itself.
 */
export default class PageStateComponent extends BaseComponent {
  // ── Locators ────────────────────────────────────────────────────────────────

  get root(): Locator {
    return this.page.locator('html');
  }

  /** The stylesheet the noAnimations fixture adds. */
  get noAnimationsStyle(): Locator {
    return this.page.locator('style[data-test="no-animations"]');
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  /** The JSON value stored under `key` in localStorage, or null. */
  async localStorageItem<T = unknown>(key: string): Promise<T | null> {
    return this.page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null') as T | null, key);
  }

  /** Whether the page can reach `url`; a blocked tracker can't. */
  async canReach(url: string): Promise<boolean> {
    return this.page.evaluate(
      target =>
        fetch(target, { mode: 'no-cors' }).then(
          () => true,
          () => false,
        ),
      url,
    );
  }

  /** Adds CSS to every page this tab loads from now on, e.g. to simulate a visual change. Call before `visit`. */
  async addStylesToEveryPage(css: string): Promise<void> {
    await this.page.addInitScript(styles => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = styles;
        document.head.append(style);
      });
    }, css);
  }

  /** Adds CSS to the page as it is now, e.g. to simulate a visual change. */
  async addStyles(css: string): Promise<void> {
    await this.page.addStyleTag({ content: css });
  }

  /** Saves the signed-in session (cookies and storage) so later tests can start from it. */
  async saveSession(file: string): Promise<void> {
    await this.page.context().storageState({ path: file });
  }

  /** Fixes the page's clock at `time`. Call before the page loads. */
  async freezeClockAt(time: Date | string): Promise<void> {
    await this.page.clock.install({ time });
  }

  // ── Verifications ───────────────────────────────────────────────────────────

  /** The page knows it's under test (pageSetup fixture). */
  async shouldBeMarkedAsUnderTest(): Promise<void> {
    expect(await this.page.evaluate(() => (window as unknown as { Playwright?: boolean }).Playwright)).toBe(true);
  }

  async shouldHaveAnimationsDisabled(): Promise<void> {
    await expect(this.noAnimationsStyle).toHaveCount(1);
  }

  async shouldBlock(url: string): Promise<void> {
    expect(await this.canReach(url), `${url} should be blocked`).toBe(false);
  }

  /** The flags the app sees in `window[windowKey].flags`. */
  async shouldHaveFeatureFlags(flags: FeatureFlags, windowKey = '__APP_CONFIG__'): Promise<void> {
    const config = await this.page.evaluate(key => (window as unknown as Record<string, unknown>)[key], windowKey);
    expect(config).toEqual({ flags });
  }

  async shouldHaveInLocalStorage(key: string, value: unknown): Promise<void> {
    expect(await this.localStorageItem(key)).toEqual(value);
  }

  async shouldNotHaveInLocalStorage(key: string): Promise<void> {
    expect(await this.localStorageItem(key)).toBeNull();
  }

  /** The page's clock says it's `year`. */
  async shouldBeInYear(year: number): Promise<void> {
    expect(await this.page.evaluate(() => new Date().getUTCFullYear())).toBe(year);
  }

  /**
   * The navigation finished within the budget, checked softly so both numbers are reported; the timings are added
   * to the test's annotations. Skips the test in a browser that reports no navigation timing.
   */
  async shouldLoadWithin(budget: LoadBudget): Promise<void> {
    const timing = await this.page.evaluate(() => {
      const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      return entry ? { domContentLoaded: entry.domContentLoadedEventEnd, load: entry.loadEventEnd } : undefined;
    });
    test.skip(!timing, 'This browser reports no navigation timing');
    if (!timing) return;
    test.info().annotations.push({ type: 'timing', description: JSON.stringify(timing) });
    expect.soft(timing.domContentLoaded, 'DOMContentLoaded (ms)').toBeLessThan(budget.domContentLoaded);
    expect.soft(timing.load, 'load (ms)').toBeLessThan(budget.load);
  }
}
