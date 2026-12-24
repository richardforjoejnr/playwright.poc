import { describe, expect, it, vi } from 'vitest';

import { TRANSIENT_ERROR, withTransientRetry } from './withTransientRetry';

const noSleep = () => {
  const slept: number[] = [];
  return { slept, sleep: async (ms: number) => void slept.push(ms) };
};

describe('withTransientRetry', () => {
  it('returns the first success without retrying', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    expect(await withTransientRetry(fn)).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries transient errors with a linear backoff, then succeeds', async () => {
    const { slept, sleep } = noSleep();
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('socket hang up'))
      .mockRejectedValueOnce(new Error('read ECONNRESET'))
      .mockResolvedValue('ok');
    expect(await withTransientRetry(fn, { sleep, baseDelayMs: 100 })).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
    expect(slept).toEqual([100, 200]);
  });

  it('throws the last transient error once attempts run out', async () => {
    const { slept, sleep } = noSleep();
    const fn = vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));
    await expect(withTransientRetry(fn, { attempts: 2, sleep })).rejects.toThrow('connect ECONNREFUSED');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(slept).toEqual([1_000]);
  });

  it('throws other errors at once', async () => {
    const { slept, sleep } = noSleep();
    const fn = vi.fn().mockRejectedValue(new Error('expected 200, got 400'));
    await expect(withTransientRetry(fn, { sleep })).rejects.toThrow('expected 200, got 400');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(slept).toEqual([]);
  });

  it('treats a thrown string like an Error, and honours a custom classifier', async () => {
    const { sleep } = noSleep();
    const fn = vi.fn().mockRejectedValueOnce('ETIMEDOUT').mockResolvedValue(1);
    expect(await withTransientRetry(fn, { sleep })).toBe(1);

    const custom = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(2);
    expect(await withTransientRetry(custom, { sleep, isTransient: e => (e as Error).message === 'busy' })).toBe(2);
  });

  it('refuses fewer than one attempt', async () => {
    await expect(withTransientRetry(async () => 1, { attempts: 0 })).rejects.toThrow(RangeError);
    await expect(withTransientRetry(async () => 1, { attempts: 1.5 })).rejects.toThrow('attempts must be 1 or more');
  });

  it('knows which errors are transient', () => {
    for (const message of ['socket hang up', 'EPIPE', 'getaddrinfo EAI_AGAIN host', '502 Bad Gateway', 'status 503']) {
      expect(TRANSIENT_ERROR.test(message), message).toBe(true);
    }
    for (const message of ['404 Not Found', 'status 500', 'expected 5020 items', 'Timeout 30000ms exceeded']) {
      expect(TRANSIENT_ERROR.test(message), message).toBe(false);
    }
  });
});
