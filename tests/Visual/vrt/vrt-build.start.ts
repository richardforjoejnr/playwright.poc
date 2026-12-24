import { test as setup } from '@playwright/test';
import { PlaywrightVisualRegressionTracker } from '@visual-regression-tracker/agent-playwright';

import { localCiBuildId, writeBuildRecord } from '../../../support/visual/vrtBuild';
import { loadVrtSettings } from '../../../support/visual/vrtConfig';

/**
 * Opens the run's Visual Regression Tracker build before the `vrt` tests, and records it in reports/vrt-build.json
 * so every worker (and `npm run vrt`) uses the same one. In CI the build id comes from the run; locally it's made
 * up here, once per run.
 */
setup('open the visual regression build', async ({ browserName }) => {
  // Arrange
  const settings = loadVrtSettings();
  setup.skip(!settings.enabled, settings.enabled ? '' : settings.reason);
  if (!settings.enabled) return;
  const ciBuildId = settings.config.ciBuildId ?? localCiBuildId();
  const tracker = new PlaywrightVisualRegressionTracker(browserName, { ...settings.config, ciBuildId });

  // Act
  const build = await tracker.start();

  // Assert: the server opened a build; record it for every worker
  setup.expect(build.id, 'VRT build id').toBeTruthy();
  writeBuildRecord({ ciBuildId, buildId: build.id, projectId: build.projectId });
  console.log(`VRT build ${build.id} (${ciBuildId}) on branch ${settings.config.branchName}`);
});
