# Contributing and architecture

## Setup

```sh
nvm use && npm ci && npx playwright install chromium
```

`npm ci` installs the husky pre-commit hook, which runs Biome (lint + format) on staged files. Before opening a PR,
`npm run check` runs what CI's first job runs: lint, typecheck and unit tests.

## Folder map

```
config/                    Environments (prod = SauceDemo, localhost) and env-driven run options, validated
  index.ts                 resolveEnvironment(): ENVIRONMENT + BASE_URL / MAIL_* overrides
  runOptions.ts            retries (conditional rules), retry strategy, repeats, workers, timeouts
playwright.config.ts       Projects, reporters (local, CI, sharded), use options
merge.config.ts            Reporters for `playwright merge-reports` after sharding
tests/
  auth.setup.ts            Signs in once per role and saves the session (setup project)
  <Area>/*.spec.ts         Specs, tagged by speed (@smoke/@regression) and area (@login, @cart…)
  Visual/*.visual.ts       WebP visual snapshots (visual project, on demand)
  Visual/vrt/              Visual Regression Tracker checks (vrt project) and its build start/finish projects
  Demo/*.demo.ts           Video demo (demo project, on demand)
support/
  fixtures/                One fixture per file, merged in index.ts: the only `test` specs import
  pages/                   Page objects: locator getters, user actions, `should…` assertions
  auth/                    Roles and saved-session freshness (cookie and JWT expiry)
  helper/                  Small, framework-agnostic helpers (email, retry, waits, data, OpenAPI, TOTP, flags)
  reporters/               Custom reporters: browser errors, changed-files selection
  visual/                  Visual Regression Tracker settings, build record and review API client
  prArtifacts/             Builds the PR artifacts from an HTML report, with redaction
  testSelection/           Changed files → tags engine, and the map for this repo
  flakyRun/                Flaky selection parsing, Playwright args, PR history
  utils/                   CSV, clock, logger
scripts/                   CLIs: flaky run/history, flake report, PR artifacts, test selection, VRT review
.github/workflows/         CI (sharded), PR artifacts, mutation, flaky check, flake report, manual run
docs/                      Email and PR Artifacts guides
```

Unit tests sit next to the code they test (`*.test.ts`, Vitest). Playwright specs live only under `tests/`.

## Conventions

- **Import `test` and `expect` from `support/fixtures`**, never from `@playwright/test`, in specs.
- **Locators**: `getByRole` first, then `getByTestId` (`data-test`). No CSS chains or XPath unless nothing else exists.
- **No hard waits.** No `waitForTimeout`, no `networkidle`. Wait on web-first assertions, a response
  (`waitForApiResponse`) or the mailbox's polling.
- **Page objects** expose locators as getters (not field initialisers; see the 1.65 `useDefineForClassFields` change),
  actions named for the user's intent, and assertions named `should…`. They don't assert on behalf of a test's
  scenario.
- **Every test can run alone and in parallel**: no ordering, no shared mutable data. Create data through `testData`
  and email addresses with `generateEmail()`.
- **Tag every test** with a speed tag and an area tag. A new area needs a rule in `support/testSelection/maps/self.ts`.
- **Fail with a reason.** Assertion messages, problem lists and errors name what was expected and what happened.
- **Pure logic gets unit tests.** If it doesn't need a browser, test it with Vitest and add it to Stryker's `mutate`.

## Design decisions

1. **Fixtures over base classes and hooks.** Setup that every test needs is an auto fixture; optional setup is an
   option fixture (`test.use`). Fixtures compose with `mergeTests`, are lazy, and tear down even when a test fails.
2. **Diagnostics never fail tests.** Page errors, console errors and failed requests are attached and summarised, not
   asserted. Zero-tolerance JS-error checks turn third-party noise into flakes; tests fail on their own assertions.
3. **Sessions are saved once per role** in a setup project (visible in the report and trace) and reused while fresh,
   instead of logging in through the UI in every test.
4. **Providers behind interfaces.** The mailbox's filtering, polling and link logic is written once; a provider only
   fetches. The same idea keeps auth, selection maps and flake-report sources swappable.
5. **Config fails loudly.** Unknown environments, bad retry counts or worker values stop the run before it starts,
   rather than silently testing the wrong thing.
6. **Retries are conditional and visible.** One retry for an ordinary failure, more for infrastructure crashes, queued
   after unrun tests (`deferred`). The flaky check turns retries off, because a retried pass hides flakiness.
7. **CI scales by sharding, reports once.** Shards write blob reports; one merge job produces every report, so PR
   artifacts, Slack and the flake report read a single source.
8. **PR feedback where reviewers are.** Failures go to the PR's Artifacts tab, redacted, pinned to the tested commit,
   and honest when the infrastructure, not the PR, failed.
9. **Selection is safe by default.** Anything unmapped, framework-wide or touching many areas runs the full suite;
   only clearly scoped changes run a subset, and pushes to `main` always run everything.
10. **The framework is tested like product code.** Its pure logic has unit tests, and mutation testing checks those
    tests would catch a real change.

## Adding things

- **A page**: `support/pages/<Name>.page.ts` extending `BasePage`, then add it to `pagesFor` and `pageInstance` in
  `support/fixtures/pageManager.ts`.
- **A fixture**: its own file in `support/fixtures/`, added to `mergeTests` in `index.ts`.
- **An environment**: a file in `config/` and an entry in `environments` in `config/index.ts`.
- **A mail provider**: implement `MailProvider`, add its name to `MAIL_PROVIDERS` and a case to `createMailProvider`.
