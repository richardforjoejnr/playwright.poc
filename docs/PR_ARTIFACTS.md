# Playwright results in the PR's Artifacts tab

Every CI run on a pull request publishes its results to the PR's **Artifacts** tab, pinned to the commit it tested,
using GitHub's [pull request artifacts](https://github.blog/changelog/2026-12-15-pull-request-artifacts-public-preview/)
(public preview). Reviewers read failures, errors, screenshots and diagnostics without downloading anything.

## What gets published

| Artifact                       | Contents                                                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Playwright failures**        | Markdown: counts, commit, duration, each failing test with its error, screenshot and diagnostics (failed requests, console and page errors).                                                                             |
| **Playwright failure gallery** | The same on one self-contained HTML page, screenshots inlined.                                                                                                                                                           |
| **Playwright report**          | The HTML report, patched to render in GitHub's sandboxed viewer: the failures-only report (`onlyFailures`) when tests failed or were flaky, the full report when everything passed (a failures-only one would be empty). |

### Visual regression

The [visual regression workflow](../.github/workflows/visual-regression.yml) publishes two more, from its Visual
Regression Tracker builds (see [VISUAL_REGRESSION.md](VISUAL_REGRESSION.md)):

| Artifact                      | Contents                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Visual regression**         | Markdown: per build (compare, change), every screenshot with its status (✅ ok, 🆕 new, ❌ unresolved) and difference.                                                                                           |
| **Visual regression gallery** | One self-contained HTML page: each screenshot that needs review with its baseline, the new screenshot and the highlighted difference inlined, so it stays readable after the job's throwaway VRT server is gone. |

Built by `npm run vrt -- artifacts` (logic in `support/visual/vrtArtifacts.ts`, unit and mutation tested), with the
same redaction, stale-commit check and "never changes the run's result" rule as the Playwright artifacts.

Built by `scripts/pr-artifacts.command.ts` from the merged HTML report (logic in `support/prArtifacts/`), and
published by `.github/workflows/playwright_pr_artifacts.yml`, which `playwright.yml` calls after merging the shards.

## Safety and correctness

- **Redaction** (`redact()` in `support/prArtifacts/runSummary.ts`, unit tested): colour codes, JWTs, bearer tokens,
  `Authorization` values, credentials in URLs, query strings and fragments of any URL (absolute, `ws(s)://` and
  relative), and the values of secret-looking fields (`password`, `token`, `secret`, `api_key`, `otp`, …) in JSON,
  escaped JSON, object literals and form bodies.
- **Only `https://` report links** are kept, so a link can never run script.
- **Stale commits are skipped**: publishing replaces artifacts of the same name, so if the PR moved on while the run
  was going, nothing is published.
- **Infrastructure failures are flagged**: when a job failed outside the "Run Playwright tests" step (browser install,
  npm, disk space, time limit…), the artifacts say so and that the failures may not be the PR's fault. Only the
  matched cause is published, never the job log.
- **No report, still an answer**: when the test jobs wrote no report, the artifacts say why instead of disappearing.
- **Never changes the run's result**: every step continues on error.
- **Forks are skipped**: their tokens can't write to the PR.

## Turn the tab on (once, per person)

1. On GitHub, open your profile picture (top right) → **Feature preview**.
2. Select **Pull Request Artifacts** and choose **Enable**.
3. Reload the PR. An **Artifacts** tab appears next to **Files changed**.

With the preview off, the artifacts are still published; you just can't see them.

## Repository settings

- **Settings → Actions → General → Workflow permissions**: the default read-only token is fine, because the calling job
  grants `contents: write`, `pull-requests: write` and `actions: read` itself. If your organisation restricts
  workflows from raising permissions, allow it for this repo.
- Optional: publish the full HTML report to static hosting (e.g. GitHub Pages) and pass its URL as the `report_url`
  input, so the artifacts link to a copy where traces open (they can't in GitHub's viewer).

## Traces and the full report

Open the run (the PR check's **Details**), download **playwright-report** from the run's Artifacts, then:

```sh
npx playwright show-report ~/Downloads/playwright-report
```

## Try it locally

```sh
CI=1 npx playwright test           # writes playwright-report/ and playwright-report-failures/
VIEWER_REPORT_DIR=playwright-report-failures npm run pr-artifacts -- playwright-report pr-artifacts
open pr-artifacts/gallery.html
```
