/**
 * Levelled logging for helpers and fixtures, so a run is quiet unless asked otherwise.
 *
 * - LOG_LEVEL=debug|info|warn|error (default: warn)
 * - SILENT=true disables all output
 */
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export function parseLogLevel(value: string | undefined, fallback: LogLevel = 'warn'): LogLevel {
  const level = value?.trim().toLowerCase();
  return (LOG_LEVELS as readonly string[]).includes(level ?? '') ? (level as LogLevel) : fallback;
}

export function shouldLog(level: LogLevel, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SILENT === 'true') return false;
  return LOG_LEVELS.indexOf(level) >= LOG_LEVELS.indexOf(parseLogLevel(env.LOG_LEVEL));
}

const write = (level: LogLevel, sink: (...args: unknown[]) => void) => (message: string, data?: unknown) => {
  if (!shouldLog(level)) return;
  const line = `[${level}] ${message}`;
  if (data === undefined) sink(line);
  else sink(line, data);
};

// Looked up on each call, so a test (or a reporter) can replace console methods.
export const logger = {
  debug: write('debug', (...args) => console.debug(...args)),
  info: write('info', (...args) => console.info(...args)),
  warn: write('warn', (...args) => console.warn(...args)),
  error: write('error', (...args) => console.error(...args)),
};
