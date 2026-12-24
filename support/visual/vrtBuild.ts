import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Config } from '@visual-regression-tracker/sdk-js';

import { loadVrtSettings, VRT_BUILD_FILE, type VrtSettings } from './vrtConfig';

/** The build a run reports into, as the `vrt-build-start` project records it. */
export interface VrtBuildRecord {
  ciBuildId: string;
  buildId?: string;
  projectId?: string;
}

export function readBuildRecord(file: string = VRT_BUILD_FILE): VrtBuildRecord | undefined {
  if (!existsSync(file)) return undefined;
  const record = JSON.parse(readFileSync(file, 'utf8')) as Partial<VrtBuildRecord>;
  return typeof record.ciBuildId === 'string' && record.ciBuildId ? (record as VrtBuildRecord) : undefined;
}

export function writeBuildRecord(record: VrtBuildRecord, file: string = VRT_BUILD_FILE): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
}

/** An id for a local run's build: unique per run, readable in the VRT UI. */
export function localCiBuildId(now: Date = new Date()): string {
  return `local-${now.toISOString().replace(/[:.]/g, '-')}`;
}

/**
 * The settings every worker uses: like loadVrtSettings, but a local run (no CI build id) takes the one the
 * `vrt-build-start` project recorded, so all workers report into the same build.
 */
export function loadRunSettings(buildFile: string = VRT_BUILD_FILE): VrtSettings {
  const settings = loadVrtSettings();
  const record = readBuildRecord(buildFile);
  if (!settings.enabled || settings.config.ciBuildId || !record) return settings;
  const config: Config = { ...settings.config, ciBuildId: record.ciBuildId };
  return { ...settings, config };
}
