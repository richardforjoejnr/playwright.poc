/**
 * Named timeouts, so a wait says what it is for and the suite tunes them in one place. Prefer Playwright's
 * auto-waiting and web-first assertions; these are for the waits that need an explicit bound.
 */
export const TIMEOUTS = {
  /** Quick element checks */
  SHORT: 3_000,
  /** Standard element visibility */
  MEDIUM: 5_000,
  /** Spinners, API responses, heavier operations */
  LONG: 10_000,
  /** Uploads, downloads, email delivery */
  EXTRA_LONG: 30_000,
} as const;

export const RETRY = {
  ATTEMPTS: 3,
  /** Grows linearly per attempt: 1 s, 2 s, … */
  BASE_DELAY_MS: 1_000,
} as const;
