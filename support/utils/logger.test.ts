import { afterEach, describe, expect, it, vi } from 'vitest';

import { logger, parseLogLevel, shouldLog } from './logger';

describe('logger', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('parses levels, falling back for unknown ones', () => {
    expect(parseLogLevel(' DEBUG ')).toBe('debug');
    expect(parseLogLevel('verbose')).toBe('warn');
    expect(parseLogLevel(undefined, 'info')).toBe('info');
  });

  it('logs at or above the configured level, and nothing when silent', () => {
    expect(shouldLog('warn', {})).toBe(true);
    expect(shouldLog('info', {})).toBe(false);
    expect(shouldLog('debug', { LOG_LEVEL: 'debug' })).toBe(true);
    expect(shouldLog('warn', { LOG_LEVEL: 'error' })).toBe(false);
    expect(shouldLog('error', { SILENT: 'true' })).toBe(false);
  });

  it('writes with a level prefix, and data when given', () => {
    vi.stubEnv('LOG_LEVEL', 'info');
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    logger.info('hello');
    logger.info('with data', { a: 1 });
    logger.debug('hidden');
    expect(info.mock.calls).toEqual([['[info] hello'], ['[info] with data', { a: 1 }]]);
    expect(debug).not.toHaveBeenCalled();
  });
});
