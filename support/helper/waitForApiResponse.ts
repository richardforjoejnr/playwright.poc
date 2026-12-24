import type { Page, Response } from '@playwright/test';

import { TIMEOUTS } from './constants';

export type UrlMatcher = string | RegExp;

export const urlMatches = (url: string, pattern: UrlMatcher) =>
  typeof pattern === 'string' ? url.includes(pattern) : pattern.test(url);

export interface WaitForApiResponseOptions {
  /** Exact status to wait for; default any 2xx. */
  status?: number;
  timeout?: number;
  /** Cancels the wait (Playwright 1.62), e.g. when another response makes this one irrelevant. */
  signal?: AbortSignal;
}

/**
 * Waits for a response whose URL matches and whose status is `status` (default: any 2xx). Start waiting before the
 * action that triggers the request:
 *
 * @example
 * const saved = waitForApiResponse(page, '/api/orders');
 * await page.getByRole('button', { name: 'Save' }).click();
 * await saved;
 *
 * @example Wait for whichever of two responses comes first, and cancel the other wait
 * const controller = new AbortController();
 * const first = await Promise.any([
 *   waitForApiResponse(page, '/api/cache', { signal: controller.signal }),
 *   waitForApiResponse(page, '/api/origin', { signal: controller.signal }),
 * ]);
 * controller.abort();
 */
export function waitForApiResponse(
  page: Page,
  pattern: UrlMatcher,
  { status, timeout = TIMEOUTS.LONG, signal }: WaitForApiResponseOptions = {},
): Promise<Response> {
  return page
    .waitForResponse(
      response =>
        urlMatches(response.url(), pattern) && (status === undefined ? response.ok() : response.status() === status),
      { timeout, ...(signal ? { signal } : {}) },
    )
    .catch(error => {
      throw new Error(
        `No ${status ?? '2xx'} response for ${String(pattern)} within ${timeout} ms: ${(error as Error).message}`,
      );
    });
}

/** Waits for one successful response per pattern. */
export function waitForApiResponses(page: Page, patterns: UrlMatcher[], options?: WaitForApiResponseOptions) {
  return Promise.all(patterns.map(pattern => waitForApiResponse(page, pattern, options)));
}
