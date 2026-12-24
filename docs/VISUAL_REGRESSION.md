# Visual regression with Visual Regression Tracker

This repo has two kinds of visual check:

|                      | `--project=visual`                           | `--project=vrt`                                                                                                  |
| -------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Engine               | Playwright's `toHaveScreenshot`              | [Visual Regression Tracker](https://github.com/Visual-Regression-Tracker/Visual-Regression-Tracker) (VRT) server |
| Baselines            | Image files in git, per OS                   | On the server, **per branch**; a new branch compares against `main`'s                                            |
| Accepting a change   | `--update-snapshots`, then commit the images | Approve in VRT's UI (or `npm run vrt -- approve`)                                                                |
| Ignoring noisy areas | `mask` in the test                           | `ignoreAreas` in the test, or drawn in the UI                                                                    |
| Infrastructure       | None                                         | A server (Docker: API, UI, Postgres)                                                                             |

`toHaveScreenshot` suits a few stable components. VRT suits a team: people who don't write tests can review
differences, branches don't fight over baseline files, and the history of every screenshot is kept.

## Running it locally

```sh
npm run vrt:up          # starts VRT in Docker; random credentials are written to .env.vrt (git-ignored)
npm run test:vrt        # first run: every screenshot is "new", so the tests fail asking for a baseline
npm run vrt -- approve  # accept them (or open http://localhost:8090, log in with .env.vrt's admin, and approve)
npm run test:vrt        # now compares: passes, or fails with a link to the difference
VRT_DEMO_CHANGE=1 npm run test:vrt   # restyles the page, to see a difference caught
npm run vrt:down        # stop (keeps baselines); npm run vrt:reset also deletes them
```

`npm run test:vrt` starts the server itself if it isn't running (the `vrt-build-start` project's `webServer`), so
`vrt:up` is only needed to keep it running between runs. `VRT_ENABLESOFTASSERT=true` records new screenshots and
differences without failing the tests, which is how a first run creates baselines in CI.

The local server never uses VRT's public default login or API key: `scripts/vrt-env.sh` generates them, once.

## Writing a check

```ts
import { test } from '../../../support/fixtures';

test('inventory', async ({ page, inventoryPage, vrt }) => {
  await inventoryPage.visit();
  await vrt.trackLocator(page.getByTestId('primary-header'), 'Inventory header', {
    screenshotOptions: { mask: [inventoryPage.shoppingCartBadge] }, // changing content stays out of the image
  });
  await vrt.trackPage('Inventory page', { diffTollerancePercent: 0.1, screenshotOptions: { fullPage: true } });
});
```

- **Names are the baseline's identity**, together with the browser, viewport, OS/device and `customTags`. Keep them
  stable and descriptive.
- Name the file `*.vrt.ts` under `tests/Visual/vrt/`; the `vrt` project runs those (Chromium, 1280×720, no retries:
  a difference is for review, not a flake).
- Each comparison is a boxed step in the report, and its VRT link and status go into the test's annotations.
- Without a server configured, tests that use `vrt` are **skipped** with the reason, not failed.

## How a run fits together

1. `vrt-build-start` opens the run's build and records it in `reports/vrt-build.json`.
2. Every worker (and every CI shard) joins that build: they share a `ciBuildId`, the GitHub run id and attempt in
   CI, or one made up per run locally, and the server finds or creates the build by it.
3. `vrt-build-finish` (its teardown) closes the build and prints a summary (also to the GitHub job summary),
   when a reviewer login (`VRT_ADMIN_EMAIL` / `VRT_ADMIN_PASSWORD`) is available.
4. `npm run vrt -- status [--expect clean|changes]` and `approve` act on that build through VRT's API.

Settings come from the environment, then `.env.vrt`: see the Visual Regression Tracker section of
[.env.example](../.env.example).

## CI

[`visual-regression.yml`](../.github/workflows/visual-regression.yml) runs on **every pull request** (whatever branch
it targets) and on pushes to `main`. It costs nothing to host, because it starts a throwaway VRT server inside the
job and proves the whole loop:

1. a baseline run (soft assert) records every screenshot as new;
2. `npm run vrt -- approve` accepts them;
3. a strict run must match exactly (`status --expect clean`): the checks are stable;
4. a run with a deliberate restyle must fail and leave the change unresolved (`status --expect changes`).

Before the server goes away, `npm run vrt -- artifacts` reads the compare and change builds, downloads the images of
every screenshot that needs review, and the job publishes them to the PR's **Artifacts** tab as **Visual regression**
(a summary table) and **Visual regression gallery** (baseline, new screenshot and difference side by side). See
[PR_ARTIFACTS.md](PR_ARTIFACTS.md). The same files are in the run's `vrt-report` artifact.

The server is gone when the job ends, so baselines don't carry over between runs. For that, host one.

## Hosting a persistent server

With a hosted server, CI compares every PR against approved baselines, and reviewers approve in the UI. Point the
workflow (or any run) at it with repository secrets `VRT_APIURL`, `VRT_APIKEY`, and for summaries
`VRT_ADMIN_EMAIL` / `VRT_ADMIN_PASSWORD` and `VRT_UI_URL`. The tests don't change.

### On AWS, cheaply

One small instance running `docker-compose.vrt.yml` is enough for a personal or small-team project:

1. **Instance:** a Lightsail instance with 2 GB of RAM, or an EC2 `t4g.small` (ARM; VRT's images are multi-arch), with
   Docker installed and about 20 GB of disk. 1 GB of RAM is tight for Postgres, the API and the UI together.
2. **Configure:** copy `docker-compose.vrt.yml` and run `scripts/vrt-env.sh` there. Set the UI's
   `REACT_APP_API_URL` and the API's `APP_FRONTEND_URL` to the public URLs instead of localhost.
3. **HTTPS and access:** put a reverse proxy with automatic certificates (e.g. Caddy) in front of the UI and API.
   Keep registration off (`REGISTRATION_ENABLED: "false"`, as here), and change the admin password after the first
   login. Open only ports 80 and 443 in the firewall; Postgres stays internal.
4. **Backups:** snapshot the disk on a schedule; baselines are in the Postgres and image volumes.

**Rough monthly cost** (approximate, check the [AWS Pricing Calculator](https://calculator.aws/) for your region):

| Setup                                                     | About                            |
| --------------------------------------------------------- | -------------------------------- |
| Lightsail, 2 GB, with a public IPv4                       | $10–12                           |
| EC2 `t4g.small` on all the time + 20 GB gp3 + public IPv4 | $17–18                           |
| The same EC2, stopped outside working hours               | $5–8 (disk and IP still billed)  |
| RDS for Postgres + a load balancer                        | $40–60; not needed at this scale |

New AWS accounts get credits that cover a setup like this for their first months.

## Troubleshooting

- **"No Visual Regression Tracker configured"**: no `VRT_APIURL` / `VRT_APIKEY` and no `.env.vrt`. Run
  `npm run vrt:up`.
- **Every screenshot is "new" on a branch:** that branch has no baselines, and neither has `VRT_SOURCEBRANCH`
  (default `main`). Approve once on `main`, or on the branch.
- **A difference you can't see:** fonts and anti-aliasing differ between machines; VRT records the OS with each
  screenshot, so compare like with like, and use `diffTollerancePercent` for sub-pixel noise.
- **401 from the API:** the API key doesn't match the server's. A server seeded before `.env.vrt` changed keeps its
  old key: `npm run vrt:reset`, then `npm run vrt:up`.
