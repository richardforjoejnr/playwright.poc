import { RETRY } from '../constants';

/** Errors that come from the network or the environment, not from the behaviour under test. */
export const TRANSIENT_ERROR = /socket hang up|ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|EAI_AGAIN|\b50[234]\b/;

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  /** Which errors are worth another attempt; anything else is thrown at once. */
  isTransient?: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Runs `fn`, retrying only transient failures (a dropped connection, a 502 from a proxy) with a linear backoff. Use it
 * for setup and teardown calls, never to paper over a flaky assertion.
 */
export async function withTransientRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const {
    attempts = RETRY.ATTEMPTS,
    baseDelayMs = RETRY.BASE_DELAY_MS,
    isTransient = error => TRANSIENT_ERROR.test(messageOf(error)),
    sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  } = options;
  if (!Number.isInteger(attempts) || attempts < 1) throw new RangeError(`attempts must be 1 or more, got ${attempts}`);

  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= attempts || !isTransient(error)) throw error;
      await sleep(attempt * baseDelayMs);
    }
  }
}
