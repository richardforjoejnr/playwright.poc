import { appendFileSync } from 'node:fs';
import { test as teardown } from '@playwright/test';
import { PlaywrightVisualRegressionTracker } from '@visual-regression-tracker/agent-playwright';
import { summarize, summaryMarkdown, VrtApi } from '../../../support/visual/vrtApi';
import { loadRunSettings, readBuildRecord } from '../../../support/visual/vrtBuild';

/**
 * Closes the run's build once every `vrt` test has finished (teardown of `vrt-build-start`), then prints what it
 * found, and adds it to the GitHub run summary in CI. The summary needs a reviewer login (VRT_ADMIN_EMAIL /
 * VRT_ADMIN_PASSWORD); without one the build is just closed.
 */
teardown('close the visual regression build', async ({ browserName }) => {
  const record = readBuildRecord();
  const settings = loadRunSettings();
  teardown.skip(!settings.enabled || !record?.buildId, 'No visual regression build to close');
  if (!settings.enabled || !record?.buildId) return;

  const tracker = new PlaywrightVisualRegressionTracker(browserName, settings.config);
  await tracker.start();
  await tracker.stop();

  if (!settings.adminEmail || !settings.adminPassword) return;
  const api = new VrtApi(settings.config.apiUrl, { email: settings.adminEmail, password: settings.adminPassword });
  await api.login();
  const summary = summarize(await api.testRuns(record.buildId));
  const uiUrl = process.env.VRT_UI_URL ?? 'http://localhost:8090';
  const markdown = summaryMarkdown(
    summary,
    VrtApi.buildUrl(uiUrl, { id: record.buildId, projectId: record.projectId ?? '' }),
  );
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
});
