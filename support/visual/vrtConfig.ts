import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Config } from '@visual-regression-tracker/sdk-js';
import dotenv from 'dotenv';

/** Where `npm run vrt:up` keeps the local server's generated credentials (git-ignored). */
export const VRT_ENV_FILE = path.resolve(__dirname, '..', '..', '.env.vrt');
/** Where the `vrt-setup` project records the build every worker reports into. */
export const VRT_BUILD_FILE = path.resolve(__dirname, '..', '..', 'reports', 'vrt-build.json');

export type VrtSettings =
  | { enabled: true; config: Config; adminEmail?: string | undefined; adminPassword?: string | undefined }
  | { enabled: false; reason: string };

export interface VrtSources {
  env?: NodeJS.ProcessEnv;
  /** Values from .env.vrt; real environment variables win over them. */
  envFile?: Record<string, string>;
  /** The current git branch, used when neither VRT_BRANCHNAME nor GitHub's variables name one. */
  gitBranch?: () => string | undefined;
}

const truthy = (value: string | undefined) => /^(1|true|yes|on)$/i.test(value?.trim() ?? '');

function nonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) if (value?.trim()) return value.trim();
  return undefined;
}

/**
 * The branch baselines are tracked for: VRT_BRANCHNAME, else the PR's source branch (GITHUB_HEAD_REF), else the pushed
 * branch (GITHUB_REF_NAME), else the local git branch.
 */
export function resolveBranch(env: NodeJS.ProcessEnv, gitBranch: () => string | undefined): string | undefined {
  return nonEmpty(env.VRT_BRANCHNAME, env.GITHUB_HEAD_REF, env.GITHUB_REF_NAME) ?? gitBranch();
}

/**
 * One build per CI run, shared by every worker and shard: VRT_CIBUILDID, else GitHub's run id and attempt. Locally,
 * undefined: the `vrt-setup` project then makes one up for the run.
 */
export function resolveCiBuildId(env: NodeJS.ProcessEnv): string | undefined {
  const explicit = nonEmpty(env.VRT_CIBUILDID);
  if (explicit) return explicit;
  if (env.GITHUB_RUN_ID) return `gh-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT || '1'}`;
  return undefined;
}

/**
 * Visual Regression Tracker settings from the environment (and .env.vrt). Disabled, with the reason, when the server
 * or API key isn't configured, so `vrt` tests skip instead of failing on a machine without the server.
 */
export function resolveVrtSettings({
  env = process.env,
  envFile = {},
  gitBranch = () => undefined,
}: VrtSources = {}): VrtSettings {
  const read = (key: string) => nonEmpty(env[key], envFile[key]);
  if (truthy(env.VRT_DISABLED)) return { enabled: false, reason: 'VRT_DISABLED is set' };

  const apiUrl = read('VRT_APIURL');
  const apiKey = read('VRT_APIKEY');
  if (!apiUrl || !apiKey) {
    return {
      enabled: false,
      reason: 'No Visual Regression Tracker configured (VRT_APIURL / VRT_APIKEY; run npm run vrt:up)',
    };
  }
  let url: URL | undefined;
  try {
    url = new URL(apiUrl);
  } catch {
    url = undefined;
  }
  if (!url || !/^https?:$/.test(url.protocol)) throw new Error(`VRT_APIURL is not an http(s) URL: "${apiUrl}"`);
  const branchName = resolveBranch(env, gitBranch);
  if (!branchName) return { enabled: false, reason: 'Could not tell the git branch: set VRT_BRANCHNAME' };

  const ciBuildId = resolveCiBuildId(env);
  return {
    enabled: true,
    config: {
      apiUrl: url.origin + url.pathname.replace(/\/+$/, ''),
      apiKey,
      project: read('VRT_PROJECT') ?? 'Default project',
      branchName,
      // A branch with no baselines of its own compares against main's
      sourceBranch: read('VRT_SOURCEBRANCH') ?? 'main',
      enableSoftAssert: truthy(read('VRT_ENABLESOFTASSERT')),
      ...(ciBuildId ? { ciBuildId } : {}),
    },
    adminEmail: read('VRT_ADMIN_EMAIL'),
    adminPassword: read('VRT_ADMIN_PASSWORD'),
  };
}

/** .env.vrt as key/value pairs, or {} when there's no such file. */
export function readVrtEnvFile(file: string = VRT_ENV_FILE): Record<string, string> {
  return existsSync(file) ? dotenv.parse(readFileSync(file)) : {};
}

/** The branch checked out in `cwd` (default: here), or undefined (detached HEAD, not a git repository). */
export function currentGitBranch(cwd?: string): string | undefined {
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      ...(cwd ? { cwd } : {}),
    }).trim();
    return branch && branch !== 'HEAD' ? branch : undefined;
  } catch {
    return undefined;
  }
}

/** The settings for this machine: process environment, .env.vrt, and git. */
export function loadVrtSettings(): VrtSettings {
  return resolveVrtSettings({ env: process.env, envFile: readVrtEnvFile(), gitBranch: () => currentGitBranch() });
}
