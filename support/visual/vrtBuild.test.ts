import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadRunSettings, localCiBuildId, readBuildRecord, writeBuildRecord } from './vrtBuild';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'vrt-build-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('build record', () => {
  it('round-trips, creating the folder', () => {
    const file = path.join(dir, 'nested', 'vrt-build.json');
    writeBuildRecord({ ciBuildId: 'c', buildId: 'b', projectId: 'p' }, file);
    expect(readBuildRecord(file)).toEqual({ ciBuildId: 'c', buildId: 'b', projectId: 'p' });
  });

  it('is undefined when missing or without a ciBuildId', () => {
    const file = path.join(dir, 'vrt-build.json');
    expect(readBuildRecord(file)).toBeUndefined();
    writeFileSync(file, '{"buildId":"b"}');
    expect(readBuildRecord(file)).toBeUndefined();
    writeFileSync(file, '{"ciBuildId":""}');
    expect(readBuildRecord(file)).toBeUndefined();
  });
});

describe('localCiBuildId', () => {
  it('is readable and safe in a URL', () => {
    expect(localCiBuildId(new Date('2026-12-24T09:05:03.120Z'))).toBe('local-2026-12-24T09-05-03-120Z');
  });
});

describe('loadRunSettings', () => {
  const record = (ciBuildId: string) => {
    const file = path.join(dir, 'vrt-build.json');
    writeBuildRecord({ ciBuildId }, file);
    return file;
  };

  const stubServer = () => {
    vi.stubEnv('VRT_APIURL', 'http://localhost:4200');
    vi.stubEnv('VRT_APIKEY', 'KEY');
    vi.stubEnv('VRT_BRANCHNAME', 'b');
    vi.stubEnv('GITHUB_RUN_ID', '');
  };

  it('uses the recorded build id for a local run', () => {
    stubServer();
    vi.stubEnv('VRT_CIBUILDID', '');
    expect(loadRunSettings(record('local-1'))).toMatchObject({ enabled: true, config: { ciBuildId: 'local-1' } });
  });

  it('keeps a CI build id over the record, and leaves it unset without one', () => {
    stubServer();
    vi.stubEnv('VRT_CIBUILDID', 'ci-7');
    expect(loadRunSettings(record('local-1'))).toMatchObject({ config: { ciBuildId: 'ci-7' } });
    vi.stubEnv('VRT_CIBUILDID', '');
    const settings = loadRunSettings(path.join(dir, 'missing.json'));
    expect(settings.enabled && settings.config.ciBuildId).toBeUndefined();
  });

  it('stays disabled when there is no server', () => {
    vi.stubEnv('VRT_APIURL', '');
    vi.stubEnv('VRT_APIKEY', '');
    vi.stubEnv('VRT_DISABLED', 'true');
    expect(loadRunSettings(record('x')).enabled).toBe(false);
  });
});
