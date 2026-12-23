import { test as base } from '@playwright/test';

import { TestDataManager } from '../helper/testData';

export { TestDataManager } from '../helper/testData';

export const testDataManagerFixture = base.extend<{ testData: TestDataManager }>({
  testData: async ({}, use, testInfo) => {
    const manager = new TestDataManager();
    await use(manager);
    const failures = await manager.cleanup();
    if (failures.length) {
      testInfo.annotations.push({ type: 'test-data-cleanup', description: failures.join('; ') });
    }
  },
});
