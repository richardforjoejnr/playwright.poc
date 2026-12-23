import { test as base } from '@playwright/test';

import { type FeatureFlags, type FeatureFlagTarget, setFeatureFlags } from '../helper/featureFlags';

export interface FeatureFlagOptions {
  /** Where the app under test reads flags from. Set once in playwright.config.ts or per file with test.use. */
  featureFlagTarget: FeatureFlagTarget;
}

export const featureFlagsFixture = base.extend<
  FeatureFlagOptions & { featureFlags: { set(flags: FeatureFlags): Promise<void> } }
>({
  featureFlagTarget: [{ windowKey: '__APP_CONFIG__' }, { option: true }],
  featureFlags: async ({ page, featureFlagTarget }, use) => {
    await use({ set: flags => setFeatureFlags(page, flags, featureFlagTarget) });
  },
});
