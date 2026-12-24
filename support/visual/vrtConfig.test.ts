import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  currentGitBranch,
  loadVrtSettings,
  readVrtEnvFile,
  resolveBranch,
  resolveCiBuildId,
  resolveVrtSettings,
  VRT_BUILD_FILE,
  VRT_ENV_FILE,
} from './vrtConfig';

const base = { VRT_APIURL: 'http://localhost:4200', VRT_APIKEY: 'KEY', VRT_BRANCHNAME: 'feature/x' };

describe('resolveVrtSettings', () => {
  it('is disabled, with the reason, without a server or key', () => {
    expect(resolveVrtSettings({ env: {} })).toEqual({
      enabled: false,
      reason: expect.stringContaining('VRT_APIURL / VRT_APIKEY'),
    });
    expect(resolveVrtSettings({ env: { VRT_APIURL: 'http://x' } }).enabled).toBe(false);
    expect(resolveVrtSettings({ env: { VRT_APIKEY: 'KEY' } }).enabled).toBe(false);
    expect(resolveVrtSettings({ env: { ...base, VRT_APIURL: '   ' } }).enabled).toBe(false);
  });

  it.each(['1', 'true', 'YES', 'on'])('is disabled by VRT_DISABLED=%s', value => {
    expect(resolveVrtSettings({ env: { ...base, VRT_DISABLED: value } })).toEqual({
      enabled: false,
      reason: 'VRT_DISABLED is set',
    });
  });

  it('applies defaults', () => {
    const settings = resolveVrtSettings({ env: base });
    expect(settings).toEqual({
      enabled: true,
      config: {
        apiUrl: 'http://localhost:4200',
        apiKey: 'KEY',
        project: 'Default project',
        branchName: 'feature/x',
        sourceBranch: 'main',
        enableSoftAssert: false,
      },
      adminEmail: undefined,
      adminPassword: undefined,
    });
  });

  it('reads every option, trimmed, and strips trailing slashes from the API URL', () => {
    const settings = resolveVrtSettings({
      env: {
        ...base,
        VRT_APIURL: ' https://vrt.example.com/api// ',
        VRT_PROJECT: ' Storefront ',
        VRT_SOURCEBRANCH: 'develop',
        VRT_ENABLESOFTASSERT: 'true',
        VRT_CIBUILDID: 'build-7',
        VRT_ADMIN_EMAIL: 'me@example.com',
        VRT_ADMIN_PASSWORD: 'pw',
      },
    });
    expect(settings).toMatchObject({
      enabled: true,
      config: {
        apiUrl: 'https://vrt.example.com/api',
        project: 'Storefront',
        sourceBranch: 'develop',
        enableSoftAssert: true,
        ciBuildId: 'build-7',
      },
      adminEmail: 'me@example.com',
      adminPassword: 'pw',
    });
  });

  it('takes values from .env.vrt, with the environment winning', () => {
    const settings = resolveVrtSettings({
      env: { VRT_BRANCHNAME: 'main', VRT_PROJECT: 'From env' },
      envFile: {
        VRT_APIURL: 'http://localhost:4200',
        VRT_APIKEY: 'FILEKEY',
        VRT_PROJECT: 'From file',
        VRT_ADMIN_PASSWORD: 'filepw',
      },
    });
    expect(settings).toMatchObject({
      enabled: true,
      config: { apiKey: 'FILEKEY', project: 'From env' },
      adminPassword: 'filepw',
    });
  });

  it.each(['not a url', 'localhost:4200', 'ftp://vrt.example.com'])('rejects %j as the API URL', apiUrl => {
    expect(() => resolveVrtSettings({ env: { ...base, VRT_APIURL: apiUrl } })).toThrow(
      `VRT_APIURL is not an http(s) URL: "${apiUrl}"`,
    );
  });

  it('is disabled when no branch can be told', () => {
    const { VRT_BRANCHNAME: _, ...noBranch } = base;
    expect(resolveVrtSettings({ env: noBranch, gitBranch: () => undefined })).toEqual({
      enabled: false,
      reason: 'Could not tell the git branch: set VRT_BRANCHNAME',
    });
    expect(resolveVrtSettings({ env: noBranch, gitBranch: () => 'local' })).toMatchObject({
      config: { branchName: 'local' },
    });
  });

  it.each(['0', 'false', '', 'no'])('keeps soft assert off for %j', value => {
    expect(resolveVrtSettings({ env: { ...base, VRT_ENABLESOFTASSERT: value } })).toMatchObject({
      config: { enableSoftAssert: false },
    });
  });
});

describe('resolveBranch', () => {
  const git = () => 'from-git';
  it.each([
    [{ VRT_BRANCHNAME: 'explicit', GITHUB_HEAD_REF: 'pr', GITHUB_REF_NAME: 'ref' }, 'explicit'],
    [{ GITHUB_HEAD_REF: 'pr-branch', GITHUB_REF_NAME: '12/merge' }, 'pr-branch'],
    [{ GITHUB_HEAD_REF: '', GITHUB_REF_NAME: 'main' }, 'main'],
    [{}, 'from-git'],
  ])('%j -> %s', (env, expected) => {
    expect(resolveBranch(env, git)).toBe(expected);
  });
});

describe('resolveCiBuildId', () => {
  it.each([
    [{ VRT_CIBUILDID: ' mine ', GITHUB_RUN_ID: '9' }, 'mine'],
    [{ GITHUB_RUN_ID: '9', GITHUB_RUN_ATTEMPT: '2' }, 'gh-9-2'],
    [{ GITHUB_RUN_ID: '9' }, 'gh-9-1'],
    [{}, undefined],
  ])('%j -> %s', (env, expected) => {
    expect(resolveCiBuildId(env)).toBe(expected);
  });
});

describe('readVrtEnvFile', () => {
  let dir: string | undefined;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  it('parses the file, or gives {} when it is missing', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'vrt-'));
    const file = path.join(dir, '.env.vrt');
    expect(readVrtEnvFile(file)).toEqual({});
    writeFileSync(file, '# comment\nVRT_APIKEY=ABC\nVRT_PROJECT=Default project\n');
    expect(readVrtEnvFile(file)).toEqual({ VRT_APIKEY: 'ABC', VRT_PROJECT: 'Default project' });
  });
});

describe('flags and URLs, exactly', () => {
  it.each(['xtrue', 'true1', 'yes please', 'on!'])('does not treat %j as true', value => {
    expect(resolveVrtSettings({ env: { ...base, VRT_ENABLESOFTASSERT: value } })).toMatchObject({
      config: { enableSoftAssert: false },
    });
    expect(resolveVrtSettings({ env: { ...base, VRT_DISABLED: value } }).enabled).toBe(true);
  });

  it('accepts padded flag values', () => {
    expect(resolveVrtSettings({ env: { ...base, VRT_ENABLESOFTASSERT: ' TRUE ' } })).toMatchObject({
      config: { enableSoftAssert: true },
    });
  });

  it.each(['xhttp://vrt.example.com', 'httpsx://vrt.example.com'])('rejects the scheme in %j', apiUrl => {
    expect(() => resolveVrtSettings({ env: { ...base, VRT_APIURL: apiUrl } })).toThrow('not an http(s) URL');
  });

  it('keeps https and a path', () => {
    expect(resolveVrtSettings({ env: { ...base, VRT_APIURL: 'https://vrt.example.com/api' } })).toMatchObject({
      config: { apiUrl: 'https://vrt.example.com/api' },
    });
  });

  it('treats blank values as unset and falls back to the file', () => {
    expect(
      resolveVrtSettings({ env: { ...base, VRT_PROJECT: '  ' }, envFile: { VRT_PROJECT: 'File project' } }),
    ).toMatchObject({ config: { project: 'File project' } });
  });
});

describe('machine sources', () => {
  it('finds .env.vrt and the build record at the repo root', () => {
    const root = path.resolve(__dirname, '..', '..');
    expect(VRT_ENV_FILE).toBe(path.join(root, '.env.vrt'));
    expect(VRT_BUILD_FILE).toBe(path.join(root, 'reports', 'vrt-build.json'));
  });

  it('reads the checked-out branch from git, and none for a detached HEAD', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'git-'));
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
    try {
      git('init', '-q', '-b', 'feature/vrt');
      git('-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
      expect(currentGitBranch(repo)).toBe('feature/vrt');
      git('checkout', '-q', '--detach');
      expect(currentGitBranch(repo)).toBeUndefined();
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('gives no branch outside a git repository', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'no-git-'));
    try {
      expect(currentGitBranch(outside)).toBeUndefined();
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('loadVrtSettings uses the environment over .env.vrt', () => {
    const env = { ...process.env };
    try {
      Object.assign(process.env, {
        VRT_APIURL: 'http://env-host:4200',
        VRT_APIKEY: 'ENVKEY',
        VRT_BRANCHNAME: 'env-branch',
        VRT_DISABLED: '',
      });
      expect(loadVrtSettings()).toMatchObject({
        enabled: true,
        config: { apiUrl: 'http://env-host:4200', apiKey: 'ENVKEY', branchName: 'env-branch' },
      });
    } finally {
      process.env = env;
    }
  });
});
