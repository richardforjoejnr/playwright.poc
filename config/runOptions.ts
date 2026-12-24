/** Reads a whole number from the environment, or `fallback` when unset; anything else is an error, not a guess. */
export function parseIntegerEnv(
  name: string,
  value: string | undefined,
  { fallback, min = 0, max = Number.MAX_SAFE_INTEGER }: { fallback: number; min?: number; max?: number },
): number {
  if (value === undefined || value.trim() === '') return fallback;
  if (!/^\d+$/.test(value.trim())) throw new Error(`${name} must be a whole number, got "${value}"`);
  const parsed = Number(value.trim());
  if (parsed < min || parsed > max) throw new Error(`${name} must be between ${min} and ${max}, got ${parsed}`);
  return parsed;
}

/** A Playwright 1.66 retry rule: `count` retries for failures whose message matches `condition` (or any, without one). */
export type RetryRule = { count: number; condition?: RegExp };

/** Failures that come from the machine, not the app: worth more retries than an ordinary failure. */
export const INFRA_FAILURE = /Target crashed|worker process exited unexpectedly|ECONNRESET/;

/** CI default: one retry for any failure, three for infrastructure failures. */
export const CI_RETRY_RULES: RetryRule[] = [{ count: 1 }, { count: 3, condition: INFRA_FAILURE }];

export const RETRY_STRATEGIES = ['immediate', 'deferred', 'isolated'] as const;
export type RetryStrategy = (typeof RETRY_STRATEGIES)[number];

export interface RunOptions {
  isCI: boolean;
  /** A number when PLAYWRIGHT_RETRIES sets one, else conditional rules in CI and 0 locally. */
  retries: number | RetryRule[];
  retryStrategy: RetryStrategy;
  repeatEach: number;
  workers: number | string | undefined;
  /** Timeouts in ms. */
  testTimeout: number;
  expectTimeout: number;
  actionTimeout: number;
  navigationTimeout: number;
}

/**
 * How a run behaves, from the environment: PLAYWRIGHT_RETRIES (a number overrides the CI retry rules; default 0
 * locally), PLAYWRIGHT_RETRY_STRATEGY (default `deferred` in CI, `immediate` locally), PLAYWRIGHT_REPEAT_EACH
 * (default 1), PLAYWRIGHT_WORKERS (a number or a percentage), and CI-aware timeouts.
 */
export function resolveRunOptions(env: NodeJS.ProcessEnv = process.env): RunOptions {
  const isCI = Boolean(env.CI);
  const workers = env.PLAYWRIGHT_WORKERS?.trim();
  if (workers && !/^\d+%?$/.test(workers)) {
    throw new Error(`PLAYWRIGHT_WORKERS must be a number or a percentage, got "${workers}"`);
  }
  const strategy = env.PLAYWRIGHT_RETRY_STRATEGY?.trim() || (isCI ? 'deferred' : 'immediate');
  if (!(RETRY_STRATEGIES as readonly string[]).includes(strategy)) {
    throw new Error(`PLAYWRIGHT_RETRY_STRATEGY must be one of ${RETRY_STRATEGIES.join(', ')}, got "${strategy}"`);
  }
  const retriesSet = Boolean(env.PLAYWRIGHT_RETRIES?.trim());
  return {
    isCI,
    retries: retriesSet
      ? parseIntegerEnv('PLAYWRIGHT_RETRIES', env.PLAYWRIGHT_RETRIES, { fallback: 0, max: 10 })
      : isCI
        ? CI_RETRY_RULES
        : 0,
    retryStrategy: strategy as RetryStrategy,
    repeatEach: parseIntegerEnv('PLAYWRIGHT_REPEAT_EACH', env.PLAYWRIGHT_REPEAT_EACH, {
      fallback: 1,
      min: 1,
      max: 100,
    }),
    workers: workers ? (workers.endsWith('%') ? workers : Number(workers)) : isCI ? '50%' : undefined,
    testTimeout: isCI ? 45_000 : 30_000,
    expectTimeout: 10_000,
    actionTimeout: isCI ? 15_000 : 10_000,
    navigationTimeout: isCI ? 30_000 : 20_000,
  };
}
