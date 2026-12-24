// @ts-check
/**
 * Mutation testing for the framework's pure logic: Stryker changes the code (flips conditions, drops statements,
 * swaps operators) and checks the unit tests notice. A surviving mutant is a behaviour no test pins down.
 * `npm run test:mutation`; the HTML report is written to reports/mutation/mutation.html.
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.mts' },
  checkers: [],
  mutate: [
    'support/helper/utils/email/**/*.ts',
    'support/prArtifacts/runSummary.ts',
    'support/prArtifacts/infraProblems.ts',
    'support/testSelection/index.ts',
    'support/helper/utils/withTransientRetry.ts',
    'config/index.ts',
    'config/runOptions.ts',
    'support/helper/utils/api/openApiSpec.ts',
    'support/auth/session.ts',
    'support/flakyRun/index.ts',
    'support/visual/vrtConfig.ts',
    'support/visual/vrtApi.ts',
    'support/visual/vrtBuild.ts',
    'support/visual/vrtArtifacts.ts',
    '!**/*.test.ts',
  ],
  coverageAnalysis: 'perTest',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['html', 'clear-text', 'progress', 'json'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  thresholds: { high: 80, low: 60, break: 75 },
  tempDirName: '.stryker-tmp',
  cleanTempDir: 'always',
  concurrency: 4,
  timeoutMS: 10_000,
};
