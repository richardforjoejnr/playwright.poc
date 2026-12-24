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
  pages/                   Page objects: one per route, built from components; journeys and `shouldBeLoaded`
  components/              Reusable UI (header, menu, product/cart lists, footer, login form, pageState): scoped
                           locators, actions, `should…` verifications
  architecture/            The spec rules (specRules.ts) and the test that enforces them on tests/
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

### Specs read as user journeys

A spec says _what_ happens, in the user's terms; _how_ lives in page objects and components. Enforced by
`support/architecture/`, which fails the unit tests when a spec breaks a rule:

- **No `page`, no locators, no `evaluate`.** Specs never ask for the `page` fixture or call `getBy…`, `locator`,
  `evaluate` or `goto`. They call page objects (`inventoryPage.products.addToCart('Backpack')`) and fixtures.
- **No `expect` on UI.** UI checks are `should…` verifications on page objects and components
  (`inventoryPage.header.shouldHaveCartCount(1)`). `expect` in a spec is for data an action returned
  (`expect(prices).toEqual([...prices].sort())`).
- **No fixed waits.** No `waitForTimeout`, no `networkidle`; verifications are web-first and wait on a state.
- **Arrange, Act, Assert in every test**, marked with `// Arrange`, `// Act` and `// Assert` comments in that order,
  in about five steps or fewer. A section can say what it holds (`// Arrange: a visitor without a session`); use
  `// Act + Assert` only where the check is the action (a blocked request, an empty mailbox). Setup lives in the
  test, not in a `beforeEach`, so each test reads top to bottom on its own.
- **Import `test` and `expect` from `support/fixtures`**, never from `@playwright/test`.

### Naming: feature, rule, example

Titles are read in the report as one sentence: _feature › rule › example_. The approach comes from
_Discovery_ and _Formulation_ (Nagy and Rose, BDD Books), used for naming only; the tests stay plain Playwright.

- **The outer `describe` is the feature**, in the user's words: `Signing in`, `Shopping cart`, `Browsing products`.
- **The nested `describe` is a rule**: a statement of how the system behaves, true for every test under it.
  `The cart badge counts the products in the cart`, `A locked-out account cannot sign in`.
- **The test title is one example of that rule**: what someone does and what happens, the words you'd put after
  "The one where…". `adding a backpack and a bike light shows 2`, `a shopper who types the wrong password is refused`.
- **BRIEF**:
  - **Business language**: shopper, cart, sign in, not "form submit", "badge element".
  - **Real data** where it reveals intent: `low to high puts the $7.99 Onesie first`.
  - **Intention revealing**: the outcome, not the mechanics.
  - **Essential**: nothing the rule doesn't need.
  - **Focused**: one rule per test, so a failure names the broken rule.
  - **Brief**: about five steps.
- **Tags go in the `tag` option**, never in the title: `test('…', { tag: '@smoke' }, …)`, so titles read as sentences
  and `--grep @smoke` still works. Titles never start with `should`, `verify`, `check` or `test that`: they name the
  behaviour, not the check. These, and the Arrange / Act / Assert layout, are enforced by `support/architecture/`.

```text
Shopping cart › The cart badge counts the products in the cart › removing the bike light again leaves 1
Signing in › A locked-out account cannot sign in › locked_out_user is told their account is locked
```

```ts
test.describe('Shopping cart', { tag: '@cart' }, () => {
  test.describe('The cart holds exactly what the shopper added', () => {
    test('a backpack added from the catalogue is the only product in the cart', { tag: '@smoke' }, async ({
      inventoryPage,
      cartPage,
    }) => {
      // Arrange
      await inventoryPage.visit();
      await inventoryPage.products.addToCart('Sauce Labs Backpack');

      // Act
      await inventoryPage.goToCart();

      // Assert
      await cartPage.shouldContain(['Sauce Labs Backpack']);
    });
  });
});
```

### Page objects and components

- **Page objects** (`support/pages/*.page.ts`) represent a route. They extend `BasePage` (or `SignedInPage` for pages
  behind sign-in), create their components in the constructor and expose them as `readonly` properties. Page-level
  methods are the journeys that span components (`logout()` opens the menu, then logs out) and `shouldBeLoaded()`.
- **Components** (`support/components/*.component.ts`) are reusable pieces of UI: header, menu, product list, cart
  list, footer, login form, and `pageState` for what the browser knows but doesn't show (globals, storage, timing,
  clock). Every locator is scoped to the component's `root`. Components never create other components; the page object
  wires them together.
- **Sections**: Locators (getters, never field initialisers; see the 1.65 `useDefineForClassFields` change), Actions
  (act and return data, never assert), Verifications (`should…`, the only place UI assertions live).
- **Selectors**, in order: `getByTestId` (`data-test`), `getByRole`, `getByText`; CSS only when nothing else exists,
  and never DOM structure (`div > span:nth-child(2)`).
- **Named timeouts.** When a wait needs an explicit bound, use `TIMEOUTS` from `support/helper/constants.ts`.

### Everything else

- **Every test can run alone and in parallel**: no ordering, no shared mutable data. Create data through `testData`
  and email addresses with `generateEmail()`.
- **Tag every test** with a speed tag and an area tag. A new area needs a rule in `support/testSelection/maps/self.ts`.
- **Fail with a reason.** Assertion messages, problem lists and errors name what was expected and what happened.
- **Pure logic gets unit tests.** If it doesn't need a browser, test it with Vitest and add it to Stryker's `mutate`.

## Design decisions

1. **Specs talk to page objects only.** A spec reads like the journey it tests, so a UI change is fixed in one page
   object or component, never across specs, and the rule is enforced by a unit test rather than by review.
2. **Fixtures over base classes and hooks.** Setup that every test needs is an auto fixture; optional setup is an
   option fixture (`test.use`). Fixtures compose with `mergeTests`, are lazy, and tear down even when a test fails.
3. **Diagnostics never fail tests.** Page errors, console errors and failed requests are attached and summarised, not
   asserted. Zero-tolerance JS-error checks turn third-party noise into flakes; tests fail on their own assertions.
4. **Sessions are saved once per role** in a setup project (visible in the report and trace) and reused while fresh,
   instead of logging in through the UI in every test.
5. **Providers behind interfaces.** The mailbox's filtering, polling and link logic is written once; a provider only
   fetches. The same idea keeps auth, selection maps and flake-report sources swappable.
6. **Config fails loudly.** Unknown environments, bad retry counts or worker values stop the run before it starts,
   rather than silently testing the wrong thing.
7. **Retries are conditional and visible.** One retry for an ordinary failure, more for infrastructure crashes, queued
   after unrun tests (`deferred`). The flaky check turns retries off, because a retried pass hides flakiness.
8. **CI scales by sharding, reports once.** Shards write blob reports; one merge job produces every report, so PR
   artifacts, Slack and the flake report read a single source.
9. **PR feedback where reviewers are.** Failures go to the PR's Artifacts tab, redacted, pinned to the tested commit,
   and honest when the infrastructure, not the PR, failed.
10. **Selection is safe by default.** Anything unmapped, framework-wide or touching many areas runs the full suite;
    only clearly scoped changes run a subset, and pushes to `main` always run everything.
11. **The framework is tested like product code.** Its pure logic has unit tests, and mutation testing checks those
    tests would catch a real change.

## Adding things

- **A page**: `support/pages/<Name>.page.ts` extending `BasePage` or `SignedInPage`, then add it to `pagesFor` and
  `pageInstance` in `support/fixtures/pageManager.ts`.
- **A component**: `support/components/<Name>.component.ts` extending `BaseComponent`, with a `root` and its locators
  scoped to it; export it from `index.ts` and create it in the page objects that show it.
- **A fixture**: its own file in `support/fixtures/`, added to `mergeTests` in `index.ts`.
- **An environment**: a file in `config/` and an entry in `environments` in `config/index.ts`.
- **A mail provider**: implement `MailProvider`, add its name to `MAIL_PROVIDERS` and a case to `createMailProvider`.
