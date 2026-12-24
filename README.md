# playwright.poc

[![CI](https://github.com/richardforjoejnr/playwright.poc/actions/workflows/playwright.yml/badge.svg)](https://github.com/richardforjoejnr/playwright.poc/actions/workflows/playwright.yml)
[![Mutation testing](https://github.com/richardforjoejnr/playwright.poc/actions/workflows/mutation.yml/badge.svg)](https://github.com/richardforjoejnr/playwright.poc/actions/workflows/mutation.yml)
![Playwright 1.66.1](https://img.shields.io/badge/Playwright-1.66.1-2EAD33?logo=playwright)
[![Visual regression](https://github.com/richardforjoejnr/playwright.poc/actions/workflows/visual-regression.yml/badge.svg)](https://github.com/richardforjoejnr/playwright.poc/actions/workflows/visual-regression.yml)
![Node 26](https://img.shields.io/badge/Node-26_LTS-339933?logo=node.js)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A production-shaped Playwright + TypeScript framework, run against the public [SauceDemo](https://www.saucedemo.com)
store. The example tests are small on purpose; the point is everything around them: how tests are structured, how
failures are diagnosed, how CI scales and reports, and how the framework's own logic is tested.

**For reviewers:** start with [What this shows](#what-this-shows), then [CONTRIBUTING.md](CONTRIBUTING.md) for the
architecture and design decisions.

## Quick start

```sh
nvm use                       # Node 26 LTS (.nvmrc)
npm ci
npx playwright install chromium
npm test                      # SauceDemo, chromium
npm run check                 # lint + typecheck + unit tests
```

Copy `.env.example` to `.env` only if you need to change something; every variable is optional and documented there.

## What this shows

| Capability                         | Where                                                                  | What it demonstrates                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Fixture-first architecture         | `support/fixtures/`                                                    | One merged `test`; each fixture does one job; specs ask for what they use.                              |
| Specs that read as journeys        | `support/architecture/`                                                | No `page`, locators or UI `expect` in specs: enforced by a unit test, not by review.                    |
| Page objects built from components | `support/pages/`, `support/components/`                                | Scoped component locators, actions that never assert, `should…` verifications, boxed `test.step`s.      |
| Multi-role auth                    | `tests/auth.setup.ts`, `support/auth/`                                 | One saved session per role, reused while fresh (cookie/JWT expiry check); `test.use({ role })`.         |
| Two users at once                  | `secondBrowser` fixture                                                | Isolated extra contexts for multi-user journeys.                                                        |
| Email testing                      | `mailbox` fixture, `docs/USING_EMAIL.md`                               | Provider-agnostic mailbox (Mailpit, SendGrid mock): wait for mail, follow its links.                    |
| Failure diagnostics                | `failureDiagnostics`, `logManager`                                     | On failure: console and page errors, 429/5xx responses, failed requests. Never fails a test on its own. |
| Run-wide page-error summary        | `support/reporters/browserErrors.reporter.ts`                          | Deduped uncaught errors → Markdown, appended to the GitHub job summary.                                 |
| Stable pages                       | `pageSetup`, `noAnimations` fixtures                                   | Tracker blocking, consent seeding, animations off.                                                      |
| Test data hygiene                  | `testData` fixture                                                     | `create`/`track` with newest-first cleanup that never masks the test's result.                          |
| Visual regression review           | `vrt` fixture, `docs/VISUAL_REGRESSION.md`                             | Visual Regression Tracker: per-branch baselines and a review UI instead of snapshot files in git.       |
| Contract testing                   | `support/helper/utils/api/openApiSpec.ts`                              | Validate requests/responses against an OpenAPI 3 spec with readable problems.                           |
| Sharded CI                         | `.github/workflows/playwright.yml`                                     | N shards → blob reports → one merged HTML, failures-only HTML, CTRF and JUnit.                          |
| PR Artifacts                       | `docs/PR_ARTIFACTS.md`                                                 | Failures, gallery, report and visual diffs in the PR's Artifacts tab, with secrets redacted.            |
| Changed-files selection            | `support/testSelection/`, `testSelection.reporter.ts`                  | PRs run only the tests their files can affect, via `reporter.preprocess()`.                             |
| Flakiness tooling                  | `npm run flaky`, `playwright_flaky.yml`, `playwright_flake_report.yml` | Repeat with retries off, PR history comment, weekly flake trends.                                       |
| Mutation-tested framework          | `stryker.config.mjs`                                                   | StrykerJS over the pure logic; CI fails below 75%.                                                      |
| Quality gates                      | Biome, strict TS, husky + lint-staged, Dependabot                      | The same checks locally, on commit and in CI.                                                           |

## Running tests

| Command                                        | Runs                                           |
| ---------------------------------------------- | ---------------------------------------------- |
| `npm test`                                     | Every test in `chromium` (setup project first) |
| `npm run test:smoke` / `test:regression`       | `--grep @smoke` / `@regression`                |
| `TAG=cart npm run test:tag`                    | Any tag                                        |
| `SHARD=2/4 npm run test:shard`                 | One shard, as CI runs it                       |
| `npm run test:allbrowsers`                     | chromium, firefox and webkit                   |
| `npx playwright test --project=email`          | Email tests; starts Mailpit (Docker) for you   |
| `npx playwright test --project=visual`         | WebP visual snapshots (baselines are per OS)   |
| `npm run test:vrt`                             | Visual Regression Tracker checks; starts VRT   |
| `npx playwright test --project=demo`           | A demo recording (video)                       |
| `npm run test:unit` / `test:mutation`          | Vitest unit tests / StrykerJS                  |
| `npm run test:ui`, `test:debug`, `show:report` | UI mode, inspector, last report                |

**Names.** Every title reads as _feature › rule › example_, e.g. `Shopping cart › The cart badge counts the products
in the cart › removing the bike light again leaves 1` (see [CONTRIBUTING.md](CONTRIBUTING.md#naming-feature-rule-example)).

**Tags**, passed as `{ tag }` rather than in titles. Speed: `@smoke` (fast confidence), `@regression` (everything else). Area: `@login`, `@inventory`,
`@cart`, `@multi-user`, `@email`, `@performance`, `@framework`. Area tags drive changed-files selection.

## Playwright 1.62–1.66 features in use

| Feature                                                                                           | Version     | Where                                                                                |
| ------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------ |
| **Conditional retries**: 1 retry, 3 for `Target crashed` / worker exits / `ECONNRESET`            | 1.66        | `config/runOptions.ts` (`PLAYWRIGHT_RETRIES` still overrides)                        |
| **`retryStrategy: 'deferred'`** in CI: retries queue behind tests not yet run, still in parallel  | 1.66 / 1.62 | `playwright.config.ts` (`PLAYWRIGHT_RETRY_STRATEGY=isolated` for one-by-one retries) |
| **Project-specific `webServer`**: Mailpit starts only for `--project=email`                       | 1.66        | `playwright.config.ts`                                                               |
| JUnit `addFileAttribute`                                                                          | 1.66        | `fullReporters()`                                                                    |
| **`failures` reporter**: failures and successful retries as they happen, no progress noise        | 1.65        | CI console                                                                           |
| **`onlyFailures` HTML report**, small enough for GitHub's PR artifact viewer                      | 1.65        | `playwright-report-failures/`                                                        |
| **`-exclusive-` lock**: a timing-budget test runs with nothing else running                       | 1.65        | `tests/Performance/PageLoad.spec.ts`                                                 |
| `test.skip('reason')` inside the test body                                                        | 1.65        | the same test, when the browser reports no navigation timing                         |
| `testRun.mode()` keeps serial suites whole when selecting tests                                   | 1.65        | `testSelection.reporter.ts`                                                          |
| `useDefineForClassFields`: page objects use getters, never field initialisers reading `this.page` | 1.65        | `support/pages/Base.page.ts`                                                         |
| `testProject.default: false` for firefox, webkit, email, visual, demo                             | 1.64        | `playwright.config.ts`                                                               |
| Video `fps` and CSS-styled action markers                                                         | 1.64        | `demo` project                                                                       |
| WebP snapshots (`expect.toHaveScreenshot.type`)                                                   | 1.64 / 1.62 | `tests/Visual/`                                                                      |
| `fullConfig.filteredProjects`                                                                     | 1.64        | `support/global-setup.ts`                                                            |
| `--shuffle`                                                                                       | 1.64        | the flakiness check                                                                  |
| `locator.visible()` instead of `:visible`                                                         | 1.63        | sidebar links in `Base.page.ts`                                                      |
| `test.step(…, { subtitle, params })`                                                              | 1.63        | `Login.page.ts`, `Inventory.page.ts`                                                 |
| Trace object with `{ dom, aria, screen }` snapshots                                               | 1.63        | `use.trace` ("Display Aria" in the trace viewer)                                     |
| `--add-reporter`                                                                                  | 1.63        | CI adds the test-selection reporter on PRs                                           |
| **`reporter.preprocess()` + `testRun.skip()`**                                                    | 1.62        | changed-files selection without a separate grep step                                 |
| `AbortSignal` on waits                                                                            | 1.62        | `waitForApiResponse({ signal })`                                                     |

Named locks (`{ lock: 'user-settings' }`, 1.63) are the tool for tests that share one mutable resource, such as a
global account setting; SauceDemo keeps its state per browser context, so no example test needs one. SauceDemo has no
iframes, so `page.frameLocator()` without a selector (1.63) isn't shown.

## Features

### Multi-role auth

`tests/auth.setup.ts` signs in once per role in `support/auth/roles.ts` and saves `.auth/<role>.json`. A saved session
is reused while its session cookie, or any JWT in its localStorage, has more than five minutes left. Specs start as
`standard`; switch with `test.use({ role: 'problem' })`, or `role: null` for signed out.

### Email

`mailbox.waitForEmail({ to, subject })`, `mailbox.linkFor(query, /token=/)` and `mailbox.expectNoEmail(query)`, over a
`MailProvider` interface with Mailpit and SendGrid-mock implementations. Configure with `MAIL_PROVIDER` and
`MAIL_API_URL` (or `mailProvider` / `mailApiUrl` in `config/`); unconfigured, email tests skip. `npm run mail:up`
starts both catchers (`docker-compose.mail.yml`). Details: [docs/USING_EMAIL.md](docs/USING_EMAIL.md).

### Failure diagnostics and page errors

Failing tests get `failed-network-requests` (429/5xx and failed requests, with method and URL) and
`browser-console-errors` attachments. Uncaught page errors are attached as `browser-page-errors` on every test, and the
browser-errors reporter writes a deduped run summary to `browser-errors.md` and the GitHub job summary. None of this
fails a test.

### Page preparation

Every page (and every `secondBrowser` page) is marked with `window.Playwright`, has trackers blocked
(`test.use({ blockedUrls })`, `null` for none), optional consent seeded into localStorage
(`test.use({ consentStorage: { key, value } })`), and animations disabled (`test.use({ disableAnimations: false })`
keeps them).

### Helpers

`withTransientRetry` (retries only network-level errors, linear backoff), `waitForApiResponse` (+ `TIMEOUTS`),
`downloadCsv` / `parseCsv` (papaparse), `installClock` / `fastForwardClock`, `logger` (`LOG_LEVEL`), `generateTotpCode`
(`MFA_TOTP_SECRET`), `setFeatureFlags` and the `featureFlags` fixture (merge flags into a window global or a
localStorage key before the app boots), `generateUniqueName`, `generateEmail`, `generatePin`.

### Visual regression with Visual Regression Tracker

Two approaches, side by side. `--project=visual` uses Playwright's `toHaveScreenshot`, with baselines committed per OS.
`--project=vrt` uses [Visual Regression Tracker](https://github.com/Visual-Regression-Tracker/Visual-Regression-Tracker),
a self-hosted server: baselines live on the server, **per branch** (a new branch compares against `main`'s), and a
reviewer approves or rejects differences, or marks areas to ignore, in its UI instead of committing images.

```sh
npm run vrt:up          # local server in Docker, random credentials in .env.vrt; UI on http://localhost:8090
npm run test:vrt        # first run: every screenshot is "new"
npm run vrt -- approve  # accept them as baselines (or in the UI)
npm run test:vrt        # compares; a difference fails with a link to it
```

Specs ask for the `vrt` fixture: `await vrt.trackPage('Inventory page')`, or `vrt.trackLocator(locator, name, { diffTollerancePercent, ignoreAreas, screenshotOptions: { mask } })`.
All workers and shards report into one build per run (`vrt-build-start` / `vrt-build-finish` projects), each
comparison is a boxed step with its VRT link in the test's annotations, and the build's summary goes to the job summary.
[`visual-regression.yml`](.github/workflows/visual-regression.yml) proves the whole loop on every PR at no cost: it
starts a throwaway server, records baselines, approves them through the API, compares strictly, then restyles the
page and checks VRT catches it. The results go to the PR's Artifacts tab as **Visual regression** and a gallery with
baseline, new screenshot and difference side by side. Hosting a persistent server (and what it costs on AWS):
[docs/VISUAL_REGRESSION.md](docs/VISUAL_REGRESSION.md).

### Contract validation

```ts
const spec = await loadOpenApiSpec('https://api.example.com/openapi.json');
expect(spec.responseProblems('get', '/items/{id}', response.status(), await response.json())).toEqual([]);
```
Problems read as sentences (`body/price must be >= 0`), so a failed assertion explains itself.

### CI: sharding, merged reports, Slack

`playwright.yml` runs lint, typecheck and unit tests, then the suite in 4 shards (`workflow_dispatch` input `shards`,
1–8). Each shard uploads a blob report; **Merge reports** builds the HTML report, the failures-only report, CTRF
(`ctrf/results.json`, with GitHub run metadata) and JUnit, and posts a Slack summary when `SLACK_WEBHOOK_URL` is set.

### PR Artifacts

Failures, a failure gallery and the report in the PR's Artifacts tab, with secrets redacted, stale commits skipped and
infrastructure failures called out. Turning on the tab and the repo settings: [docs/PR_ARTIFACTS.md](docs/PR_ARTIFACTS.md).

### Changed-files test selection

`support/testSelection/maps/self.ts` maps paths to area tags (or `ignore` / `full`). On PRs, CI lists the changed files
and adds `testSelection.reporter.ts`, which skips unaffected tests in `preprocess()`. Unmatched files, framework files
or more than five areas run everything; pushes to `main` always run everything. Try it:
`git diff --name-only origin/main... | npm run select-tests`.

### Flakiness tooling

- `FLAKY_TESTS="@cart tests/Login/Login.spec.ts" FLAKY_REPEAT_EACH=20 npm run flaky` repeats tests with retries off and
  `--shuffle`, and summarises pass/fail per test.
- On a PR, add the `flaky` label; a ` ```flaky ` block in the description (tags, spec paths, `repeat-each: N`)
  chooses the tests. Each run adds a row to a history comment on the PR.
- `playwright_flake_report.yml` reports weekly flake rates, the most flaky tests and failures a re-run turned green,
  keeping history on a `flake-history` branch.

### Mutation testing

`npm run test:mutation` runs StrykerJS (Vitest runner, per-test coverage, incremental) over mailbox filtering,
redaction, infrastructure detection, test selection, retry, config parsing, sessions, flaky selection and the OpenAPI
helper. Thresholds: high 80, low 60, break 75. CI runs it on PRs that touch that code, writes the score to the job
summary and uploads the HTML report.

## Secrets and settings

| Name                                         | Where                                  | Used by                                                    |
| -------------------------------------------- | -------------------------------------- | ---------------------------------------------------------- |
| `SLACK_WEBHOOK_URL`                          | Repository secret (optional)           | Run summaries, weekly flake report                         |
| `QASE_TOKEN`                                 | Repository secret (optional)           | Qase reporter (manual workflow)                            |
| `FLAKE_REPORT_SOURCES`                       | Repository variable (optional)         | Extra workflows in the flake report                        |
| PR Artifacts tab                             | Each reviewer's GitHub Feature preview | See [docs/PR_ARTIFACTS.md](docs/PR_ARTIFACTS.md)           |
| `VRT_APIURL`, `VRT_APIKEY` (+ `VRT_ADMIN_*`) | Secrets, only for a hosted VRT server  | See [docs/VISUAL_REGRESSION.md](docs/VISUAL_REGRESSION.md) |

Everything else is in [.env.example](.env.example).

## License

[MIT](LICENSE)
