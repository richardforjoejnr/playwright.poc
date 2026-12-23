import type { Page } from '@playwright/test';

/**
 * Clock control for time-dependent UI (session timeouts, countdowns, "x minutes ago"), so tests simulate time
 * passing instead of waiting for it. Install before the page loads.
 */
export async function installClock(page: Page, time?: Date | number | string): Promise<void> {
  await page.clock.install(time === undefined ? undefined : { time });
}

/**
 * Advances the page clock, firing every timer that comes due.
 * @param duration e.g. '02:05' (mm:ss) or 125_000 (ms)
 */
export async function fastForwardClock(page: Page, duration: string | number): Promise<void> {
  await page.clock.fastForward(duration);
}
