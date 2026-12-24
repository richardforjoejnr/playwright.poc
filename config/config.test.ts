import { describe, expect, it } from 'vitest';

import { resolveEnvironment } from '.';
import { CI_RETRY_RULES, INFRA_FAILURE, parseIntegerEnv, resolveRunOptions } from './runOptions';

describe('resolveEnvironment', () => {
  it('defaults to prod, with no mail catcher', () => {
    expect(resolveEnvironment({})).toEqual({
      name: 'Prod',
      baseUrl: 'https://www.saucedemo.com/',
      qaseProject: 'PR',
      mailProvider: undefined,
      mailApiUrl: undefined,
    });
  });

  it('picks the named environment, with its mail catcher', () => {
    const env = resolveEnvironment({ ENVIRONMENT: ' localhost ' });
    expect(env.name).toBe('localhost');
    expect(env.mailProvider).toBe('mailpit');
    expect(env.mailApiUrl).toBe('http://localhost:8025');
  });

  it('lets BASE_URL, MAIL_PROVIDER and MAIL_API_URL override the file', () => {
    const env = resolveEnvironment({
      BASE_URL: 'https://staging.example.com/',
      MAIL_PROVIDER: 'sendgrid-mock',
      MAIL_API_URL: 'http://localhost:3025',
    });
    expect(env).toMatchObject({
      baseUrl: 'https://staging.example.com/',
      mailProvider: 'sendgrid-mock',
      mailApiUrl: 'http://localhost:3025',
    });
  });

  it('ignores blank overrides', () => {
    expect(resolveEnvironment({ ENVIRONMENT: '', BASE_URL: ' ', MAIL_PROVIDER: ' ', MAIL_API_URL: '' })).toMatchObject({
      name: 'Prod',
      baseUrl: 'https://www.saucedemo.com/',
      mailProvider: undefined,
    });
  });

  it('refuses an unknown environment or provider instead of guessing', () => {
    expect(() => resolveEnvironment({ ENVIRONMENT: 'staging' })).toThrow(
      'Unknown ENVIRONMENT "staging". Known: prod, localhost',
    );
    expect(() => resolveEnvironment({ ENVIRONMENT: 'toString' })).toThrow(/Unknown ENVIRONMENT/);
    expect(() => resolveEnvironment({ MAIL_PROVIDER: 'smtp' })).toThrow(/Unknown mail provider/);
  });
});

describe('parseIntegerEnv', () => {
  it('uses the fallback when unset or blank', () => {
    expect(parseIntegerEnv('X', undefined, { fallback: 3 })).toBe(3);
    expect(parseIntegerEnv('X', '  ', { fallback: 3 })).toBe(3);
  });

  it('reads whole numbers, trimming whitespace', () => {
    expect(parseIntegerEnv('X', ' 7 ', { fallback: 0 })).toBe(7);
    expect(parseIntegerEnv('X', '0', { fallback: 3 })).toBe(0);
  });

  it('refuses anything that is not a whole number', () => {
    for (const value of ['two', '1.5', '-1', '3x', '']) {
      if (value === '') continue;
      expect(() => parseIntegerEnv('X', value, { fallback: 0 })).toThrow(`X must be a whole number, got "${value}"`);
    }
  });

  it('enforces the bounds, inclusive', () => {
    expect(parseIntegerEnv('X', '1', { fallback: 0, min: 1, max: 5 })).toBe(1);
    expect(parseIntegerEnv('X', '5', { fallback: 0, min: 1, max: 5 })).toBe(5);
    expect(() => parseIntegerEnv('X', '0', { fallback: 0, min: 1, max: 5 })).toThrow(
      'X must be between 1 and 5, got 0',
    );
    expect(() => parseIntegerEnv('X', '6', { fallback: 0, min: 1, max: 5 })).toThrow(
      'X must be between 1 and 5, got 6',
    );
  });
});

describe('retry rules', () => {
  it('retries infrastructure failures harder than ordinary ones', () => {
    expect(CI_RETRY_RULES).toEqual([{ count: 1 }, { count: 3, condition: INFRA_FAILURE }]);
    for (const message of ['Target crashed', 'worker process exited unexpectedly', 'read ECONNRESET']) {
      expect(INFRA_FAILURE.test(message), message).toBe(true);
    }
    expect(INFRA_FAILURE.test('expect(locator).toBeVisible() failed')).toBe(false);
  });

  it('lets PLAYWRIGHT_RETRIES and PLAYWRIGHT_RETRY_STRATEGY override CI', () => {
    expect(
      resolveRunOptions({ CI: '1', PLAYWRIGHT_RETRIES: '0', PLAYWRIGHT_RETRY_STRATEGY: 'isolated' }),
    ).toMatchObject({
      retries: 0,
      retryStrategy: 'isolated',
    });
    expect(resolveRunOptions({ PLAYWRIGHT_RETRIES: ' ' }).retries).toBe(0);
  });
});

describe('resolveRunOptions', () => {
  it('runs without retries and with default workers locally', () => {
    expect(resolveRunOptions({})).toEqual({
      isCI: false,
      retries: 0,
      retryStrategy: 'immediate',
      repeatEach: 1,
      workers: undefined,
      testTimeout: 30_000,
      expectTimeout: 10_000,
      actionTimeout: 10_000,
      navigationTimeout: 20_000,
    });
  });

  it('retries, uses half the cores and allows longer in CI', () => {
    expect(resolveRunOptions({ CI: 'true' })).toEqual({
      isCI: true,
      retries: CI_RETRY_RULES,
      retryStrategy: 'deferred',
      repeatEach: 1,
      workers: '50%',
      testTimeout: 45_000,
      expectTimeout: 10_000,
      actionTimeout: 15_000,
      navigationTimeout: 30_000,
    });
  });

  it('reads retries, repeats and workers from the environment', () => {
    const options = resolveRunOptions({
      CI: 'true',
      PLAYWRIGHT_RETRIES: '0',
      PLAYWRIGHT_REPEAT_EACH: '3',
      PLAYWRIGHT_WORKERS: '4',
    });
    expect(options).toMatchObject({ retries: 0, repeatEach: 3, workers: 4 });
    expect(resolveRunOptions({ PLAYWRIGHT_WORKERS: '25%' }).workers).toBe('25%');
  });

  it('refuses invalid values', () => {
    expect(() => resolveRunOptions({ PLAYWRIGHT_RETRIES: 'lots' })).toThrow(
      /PLAYWRIGHT_RETRIES must be a whole number/,
    );
    expect(() => resolveRunOptions({ PLAYWRIGHT_RETRIES: '11' })).toThrow(/between 0 and 10/);
    expect(() => resolveRunOptions({ PLAYWRIGHT_REPEAT_EACH: '0' })).toThrow(
      /PLAYWRIGHT_REPEAT_EACH must be between 1/,
    );
    expect(() => resolveRunOptions({ PLAYWRIGHT_RETRY_STRATEGY: 'later' })).toThrow(
      'PLAYWRIGHT_RETRY_STRATEGY must be one of immediate, deferred, isolated, got "later"',
    );
    expect(() => resolveRunOptions({ PLAYWRIGHT_WORKERS: 'half' })).toThrow(
      'PLAYWRIGHT_WORKERS must be a number or a percentage, got "half"',
    );
  });
});
