import { parseMailProvider } from '../support/helper/utils/email';
import { loadEnv } from './loadEnv';
import localhost from './localhost';
import prod from './prod';
import type { EnvironmentConfig } from './types';

export type { EnvironmentConfig } from './types';

export const environments = { prod, localhost } satisfies Record<string, EnvironmentConfig>;
export type EnvironmentName = keyof typeof environments;

/**
 * The config for `ENVIRONMENT` (default `prod`), with any MAIL_PROVIDER / MAIL_API_URL / BASE_URL overrides applied.
 * An unknown name throws rather than silently testing the wrong place.
 */
export function resolveEnvironment(env: NodeJS.ProcessEnv = process.env): EnvironmentConfig {
  const name = env.ENVIRONMENT?.trim() || 'prod';
  if (!Object.hasOwn(environments, name)) {
    throw new Error(`Unknown ENVIRONMENT "${name}". Known: ${Object.keys(environments).join(', ')}`);
  }
  const base = environments[name as EnvironmentName];
  const mailProvider = env.MAIL_PROVIDER?.trim() ? parseMailProvider(env.MAIL_PROVIDER) : base.mailProvider;
  return {
    ...base,
    baseUrl: env.BASE_URL?.trim() || base.baseUrl,
    mailProvider,
    mailApiUrl: env.MAIL_API_URL?.trim() || base.mailApiUrl,
  };
}

loadEnv();
const config: EnvironmentConfig = resolveEnvironment();
export default config;
