/**
 * Review a Visual Regression Tracker build from the command line (the UI does the same, with images):
 *
 *   npm run vrt -- status                      # what the last run's build found
 *   npm run vrt -- status --expect clean       # exit 1 unless nothing needs review
 *   npm run vrt -- status --expect changes     # exit 1 unless something does (proves a change is caught)
 *   npm run vrt -- approve                     # accept every new / unresolved screenshot as the baseline
 *   npm run vrt -- artifacts --out dir         # write the "Visual regression" PR artifacts (Markdown + gallery)
 *
 * Uses the build recorded in reports/vrt-build.json (or --build <id>; artifacts takes every reports/vrt-build-*.json,
 * or several --build) and a reviewer login (VRT_ADMIN_EMAIL / VRT_ADMIN_PASSWORD, from the environment or .env.vrt).
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { summarize, summaryMarkdown, VrtApi } from '../support/visual/vrtApi';
import { imagesToFetch, type VrtBuildResult, vrtGalleryHtml, vrtMarkdown } from '../support/visual/vrtArtifacts';
import { readBuildRecord, type VrtBuildRecord } from '../support/visual/vrtBuild';
import { loadVrtSettings, VRT_BUILD_FILE } from '../support/visual/vrtConfig';

const uiUrl = () => process.env.VRT_UI_URL ?? 'http://localhost:8090';

/** The builds `artifacts` reports on: each stage's saved record (vrt-build-<stage>.json), else the last run's. */
function recordedBuilds(): VrtBuildRecord[] {
  const dir = path.dirname(VRT_BUILD_FILE);
  const staged = (() => {
    try {
      return readdirSync(dir)
        .filter(file => /^vrt-build-.+\.json$/.test(file))
        .sort();
    } catch {
      return [];
    }
  })();
  const files = staged.length ? staged.map(file => path.join(dir, file)) : [VRT_BUILD_FILE];
  return files
    .map(file => readBuildRecord(file))
    .filter((record): record is VrtBuildRecord => Boolean(record?.buildId));
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { build: { type: 'string', multiple: true }, expect: { type: 'string' }, out: { type: 'string' } },
  });
  const command = positionals[0] ?? 'status';
  if (!['status', 'approve', 'artifacts'].includes(command)) {
    throw new Error(`Unknown command "${command}": use status, approve or artifacts`);
  }
  if (values.expect && !['clean', 'changes'].includes(values.expect))
    throw new Error('--expect must be clean or changes');

  const settings = loadVrtSettings();
  if (!settings.enabled) throw new Error(settings.reason);
  if (!settings.adminEmail || !settings.adminPassword) throw new Error('Set VRT_ADMIN_EMAIL and VRT_ADMIN_PASSWORD');
  const api = new VrtApi(settings.config.apiUrl, { email: settings.adminEmail, password: settings.adminPassword });
  await api.login();

  if (command === 'artifacts') {
    const out = values.out ?? 'pr-artifacts-vrt';
    const builds = values.build?.map(buildId => ({ ciBuildId: buildId, buildId })) ?? recordedBuilds();
    const results: VrtBuildResult[] = [];
    for (const { ciBuildId, buildId } of builds) {
      if (!buildId) continue;
      const build = await api.build(buildId);
      // A throwaway CI server is gone after the run, so only a hosted one gets a link
      const hosted = !/localhost|127\.0\.0\.1/.test(uiUrl());
      results.push({
        label: ciBuildId,
        runs: await api.testRuns(buildId),
        url: hosted ? VrtApi.buildUrl(uiUrl(), build) : undefined,
      });
    }
    const images = new Map<string, Buffer>();
    for (const name of imagesToFetch(results)) {
      const bytes = await api.image(name);
      if (bytes) images.set(name, bytes);
    }
    const context = { commit: process.env.HEAD_SHA, runUrl: process.env.RUN_URL };
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, 'visual-regression.md'), vrtMarkdown(results, context));
    writeFileSync(path.join(out, 'visual-regression.html'), vrtGalleryHtml(results, images, context));
    console.log(`Wrote ${out}/visual-regression.md and .html: ${results.length} build(s), ${images.size} image(s)`);
    return 0;
  }

  const buildId = values.build?.[0] ?? readBuildRecord()?.buildId;
  if (!buildId) throw new Error('No build: run the vrt project first, or pass --build <id>');
  const build = await api.build(buildId);
  const summary = summarize(await api.testRuns(buildId));
  console.log(summaryMarkdown(summary, VrtApi.buildUrl(uiUrl(), build)));

  if (command === 'approve') {
    await api.approve(summary.needsReview.map(run => run.id));
    console.log(`\nApproved ${summary.needsReview.length} screenshot(s) as baselines for ${build.branchName}.`);
    return 0;
  }
  if (values.expect === 'clean' && summary.needsReview.length) return 1;
  if (values.expect === 'changes' && !summary.needsReview.some(run => run.status === 'unresolved')) {
    console.error('\nExpected VRT to report a difference, but nothing is unresolved.');
    return 1;
  }
  return 0;
}

main().then(
  code => process.exit(code),
  error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  },
);
