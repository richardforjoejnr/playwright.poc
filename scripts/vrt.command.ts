/**
 * Review a Visual Regression Tracker build from the command line (the UI does the same, with images):
 *
 *   npm run vrt -- status                      # what the last run's build found
 *   npm run vrt -- status --expect clean       # exit 1 unless nothing needs review
 *   npm run vrt -- status --expect changes     # exit 1 unless something does (proves a change is caught)
 *   npm run vrt -- approve                     # accept every new / unresolved screenshot as the baseline
 *
 * Uses the build recorded in reports/vrt-build.json (or --build <id>) and a reviewer login (VRT_ADMIN_EMAIL /
 * VRT_ADMIN_PASSWORD, from the environment or .env.vrt).
 */
import { parseArgs } from 'node:util';

import { summarize, summaryMarkdown, VrtApi } from '../support/visual/vrtApi';
import { readBuildRecord } from '../support/visual/vrtBuild';
import { loadVrtSettings } from '../support/visual/vrtConfig';

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { build: { type: 'string' }, expect: { type: 'string' } },
  });
  const command = positionals[0] ?? 'status';
  if (!['status', 'approve'].includes(command)) throw new Error(`Unknown command "${command}": use status or approve`);
  if (values.expect && !['clean', 'changes'].includes(values.expect))
    throw new Error('--expect must be clean or changes');

  const settings = loadVrtSettings();
  if (!settings.enabled) throw new Error(settings.reason);
  if (!settings.adminEmail || !settings.adminPassword) throw new Error('Set VRT_ADMIN_EMAIL and VRT_ADMIN_PASSWORD');
  const record = readBuildRecord();
  const buildId = values.build ?? record?.buildId;
  if (!buildId) throw new Error('No build: run the vrt project first, or pass --build <id>');

  const api = new VrtApi(settings.config.apiUrl, { email: settings.adminEmail, password: settings.adminPassword });
  await api.login();
  const build = await api.build(buildId);
  const summary = summarize(await api.testRuns(buildId));
  console.log(summaryMarkdown(summary, VrtApi.buildUrl(process.env.VRT_UI_URL ?? 'http://localhost:8090', build)));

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
