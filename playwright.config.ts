import { defineConfig, devices, type ReporterDescription } from '@playwright/test';

import config from './config';
import { resolveRunOptions } from './config/runOptions';
import type { AuthOptions } from './support/fixtures/auth.fixture';
import type { MailCatcher } from './support/fixtures/mailbox.fixture';
import { loadVrtSettings } from './support/visual/vrtConfig';

const run = resolveRunOptions();
const qaseEnabled = Boolean(process.env.QASE_TOKEN && config.qaseProject);
const sharded = process.argv.some(arg => arg.startsWith('--shard'));
const BROWSER_ERRORS: ReporterDescription = ['./support/reporters/browserErrors.reporter.ts'];
const CTRF_FILE = { outputDir: 'ctrf', outputFile: 'results.json' };
const MAILPIT_URL = 'http://localhost:8025';
const vrtSettings = loadVrtSettings();
/** The `vrt` project starts the local VRT server itself when that's the one configured (npm run vrt:up's .env.vrt). */
const vrtIsLocal = !vrtSettings.enabled || /^http:\/\/(localhost|127\.0\.0\.1):4200$/.test(vrtSettings.config.apiUrl);

/** Where a CI run came from, recorded in the CTRF results. */
export function ctrfMetadata(env: NodeJS.ProcessEnv = process.env) {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = env;
  return {
    appName: GITHUB_REPOSITORY ?? 'playwright.poc',
    buildName: env.GITHUB_WORKFLOW,
    buildNumber: GITHUB_RUN_ID && `${GITHUB_RUN_ID}/${GITHUB_RUN_ATTEMPT ?? 1}`,
    buildUrl: GITHUB_RUN_ID && `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`,
    branchName: env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME,
    commit: env.GITHUB_SHA,
    testEnvironment: config.name,
  };
}

/** Everything a CI run reports. A sharded run writes blobs instead, and merge.config.ts uses this on the merged run. */
export function fullReporters(): ReporterDescription[] {
  const reporters: ReporterDescription[] = [
    // Prints failures and successful retries as they happen, then a summary: no progress noise in CI logs (1.65).
    ['failures'],
    ['html', { open: 'never' }],
    // A slim report of only the failing and flaky tests (1.65), small enough for GitHub's PR artifact viewer.
    ['html', { open: 'never', outputFolder: 'playwright-report-failures', onlyFailures: true }],
    ['junit', { outputFile: 'reports/junit.xml', addFileAttribute: true }],
    ['playwright-ctrf-json-reporter', { ...CTRF_FILE, ...ctrfMetadata() }],
    BROWSER_ERRORS,
  ];
  if (qaseEnabled) {
    reporters.push([
      'playwright-qase-reporter',
      {
        mode: 'testops',
        environment: config.name,
        testops: {
          api: { token: process.env.QASE_TOKEN },
          project: config.qaseProject,
          uploadAttachments: true,
          run: { title: `Automated run - ${config.name} - ${new Date().toISOString()}`, complete: true },
        },
      },
    ]);
  }
  return reporters;
}

const localReporters: ReporterDescription[] = [
  ['list'],
  ['html', { open: 'on-failure' }],
  // Local runs write CTRF too, so `npm run flaky` can count the runs of each test.
  ['playwright-ctrf-json-reporter', CTRF_FILE],
  BROWSER_ERRORS,
];

/** The `email` project reads the catcher MAIL_PROVIDER / MAIL_API_URL name, else the Mailpit it starts itself. */
const emailCatcher: MailCatcher = config.mailProvider
  ? { provider: config.mailProvider, apiUrl: config.mailApiUrl }
  : { provider: 'mailpit', apiUrl: MAILPIT_URL };

/**
 * See https://playwright.dev/docs/test-configuration. A plain `npx playwright test` runs only `chromium` (projects
 * with `default: false` run when named with --project). Tags (@smoke, @regression, area tags) select with --grep.
 */
export default defineConfig<AuthOptions, { mailCatcher: MailCatcher }>({
  testDir: './tests',
  globalSetup: './support/global-setup.ts',
  fullyParallel: true,
  forbidOnly: run.isCI,
  // In CI: 1 retry for any failure, 3 for crashes and dropped connections (1.66), queued after the tests that have
  // not run yet ('deferred'). PLAYWRIGHT_RETRIES and PLAYWRIGHT_RETRY_STRATEGY override both.
  retries: run.retries,
  retryStrategy: run.retryStrategy,
  repeatEach: run.repeatEach,
  workers: run.workers,
  timeout: run.testTimeout,
  expect: {
    timeout: run.expectTimeout,
    // Unnamed visual snapshots are stored as lossless WebP (1.64): smaller than PNG.
    toHaveScreenshot: { type: 'webp', maxDiffPixelRatio: 0.01 },
  },
  reporter: run.isCI && sharded ? [['blob'], ['failures']] : run.isCI ? fullReporters() : localReporters,
  use: {
    baseURL: config.baseUrl,
    testIdAttribute: 'data-test',
    actionTimeout: run.actionTimeout,
    navigationTimeout: run.navigationTimeout,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Aria and screen snapshots on every action (1.63): the trace viewer's "Display Aria" mode shows them side by side.
    trace: { mode: 'retain-on-failure', snapshots: { dom: true, aria: true, screen: true } },
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      dependencies: ['setup'],
      testIgnore: [/Email\//, /\.visual\.ts$/, /\.demo\.ts$/, /\.vrt\.ts$/],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      default: false,
      dependencies: ['setup'],
      testIgnore: [/Email\//, /\.visual\.ts$/, /\.demo\.ts$/],
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      default: false,
      dependencies: ['setup'],
      testIgnore: [/Email\//, /\.visual\.ts$/, /\.demo\.ts$/],
      use: { ...devices['Desktop Safari'] },
    },
    {
      // `--project=email` starts Mailpit only when this project is selected (project webServer, 1.66).
      name: 'email',
      default: false,
      testMatch: /Email\/.*\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], mailCatcher: emailCatcher },
      ...(emailCatcher.apiUrl === MAILPIT_URL && {
        webServer: {
          command: 'docker compose -f docker-compose.mail.yml up mailpit',
          url: `${MAILPIT_URL}/api/v1/info`,
          reuseExistingServer: true,
          timeout: 120_000,
          gracefulShutdown: { signal: 'SIGINT', timeout: 10_000 },
        },
      }),
    },
    {
      // Visual baselines depend on the OS's font rendering, so they run on demand: --project=visual.
      name: 'visual',
      default: false,
      dependencies: ['setup'],
      testMatch: /.*\.visual\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
    },
    {
      // Opens the run's Visual Regression Tracker build, and starts the local server when it's the one configured
      // (project webServer, 1.66). Its teardown closes the build once the vrt tests are done.
      name: 'vrt-build-start',
      default: false,
      testMatch: /vrt-build\.start\.ts$/,
      teardown: 'vrt-build-finish',
      ...(vrtIsLocal && {
        webServer: {
          command: 'sh scripts/vrt-env.sh && docker compose --env-file .env.vrt -f docker-compose.vrt.yml up',
          url: 'http://localhost:4200/health',
          reuseExistingServer: true,
          timeout: 300_000,
          gracefulShutdown: { signal: 'SIGINT', timeout: 20_000 },
        },
      }),
    },
    { name: 'vrt-build-finish', default: false, testMatch: /vrt-build\.finish\.ts$/ },
    {
      // Visual comparisons against a Visual Regression Tracker server: --project=vrt (see tests/Visual/vrt/).
      // Pinned viewport and Linux-or-not are recorded with each screenshot, so baselines never mix platforms.
      name: 'vrt',
      default: false,
      dependencies: ['setup', 'vrt-build-start'],
      testMatch: /\.vrt\.ts$/,
      // A retry would submit the same screenshots to the build again; a difference is for review, not a flake
      retries: 0,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
    },
    {
      // A recording for demos and bug reports: smooth 30 fps video with styled action markers (1.64).
      name: 'demo',
      default: false,
      dependencies: ['setup'],
      testMatch: /.*\.demo\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        video: {
          mode: 'on',
          size: { width: 1280, height: 720 },
          fps: 30,
          show: {
            actions: {
              position: 'top-right',
              style: {
                point: 'width: 18px; height: 18px; border-radius: 50%; background: rgba(226, 35, 26, .8)',
                highlight: 'outline: 2px solid #e2231a; background: rgba(226, 35, 26, .08)',
                title: 'font: 600 15px system-ui, sans-serif',
              },
            },
          },
        },
      },
    },
  ],
});
