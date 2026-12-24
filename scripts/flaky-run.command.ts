#!/usr/bin/env node
/**
 * Runs the flakiness check: the selected tests, each repeated with retries off.
 *
 *   FLAKY_TESTS="@smoke tests/Inventory/Inventory.spec.ts" FLAKY_REPEAT_EACH=20 npm run flaky
 *   PR_BODY="$(gh pr view 123 --json body -q .body)" npm run flaky
 *
 * Environment:
 *   FLAKY_TESTS        space-separated @tags and tests/….spec.ts paths (a manual run's input)
 *   FLAKY_REPEAT_EACH  repeat count (a manual run's input)
 *   PR_BODY            a PR description; its ```flaky block is used when the two above are unset
 *   FLAKY_GREP_INVERT  tests never to repeat, e.g. @destructive
 *
 * With none of them it repeats the whole suite. A summary goes to $GITHUB_STEP_SUMMARY (stdout when unset), and
 * the outcome to flaky-result.json for scripts/flaky-history.command.ts.
 *
 * Flags:
 *   --check   only read the selection and print the command, so a bad selection fails before the stack starts
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

import {
  chooseFlakySelection,
  countRuns,
  displayCommand,
  flakyPlaywrightArgs,
  resultsSummary,
  selectionSummary,
} from '../support/flakyRun';
import { FLAKY_RESULT_FILE, type FlakyRunResult } from '../support/flakyRun/history';

function summarise(lines: string[]) {
  const markdown = `${lines.join('\n')}\n`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  else console.log(`\n${markdown}`);
}

const record = (result: FlakyRunResult) => writeFileSync(FLAKY_RESULT_FILE, JSON.stringify(result));

let choice: ReturnType<typeof chooseFlakySelection>;
try {
  choice = chooseFlakySelection({
    tests: process.env.FLAKY_TESTS,
    repeatEach: process.env.FLAKY_REPEAT_EACH,
    prBody: process.env.PR_BODY,
  });
} catch (error) {
  console.error((error as Error).message);
  summarise(['## Flakiness check', '', `**Not run:** ${(error as Error).message}`]);
  record({ status: 'refused', reason: (error as Error).message });
  process.exit(2);
}

const { selection, source } = choice;
const args = flakyPlaywrightArgs(selection);
if (process.argv.includes('--check')) {
  console.log(`Selection from ${source}: ${displayCommand(args)}`);
  process.exit(0);
}
summarise(selectionSummary(selection, source));

const resultsFile = 'ctrf/results.json';
rmSync(resultsFile, { force: true });
record({ status: 'started', selection });

console.log(`Running: ${displayCommand(args)}`);
// The flags decide the run; PLAYWRIGHT_* keep playwright.config.ts consistent with them.
const run = spawnSync('npx', ['playwright', ...args], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PLAYWRIGHT_REPEAT_EACH: String(selection.repeatEach),
    PLAYWRIGHT_RETRIES: '0',
  },
});

const exitCode = run.status ?? 1;
if (existsSync(resultsFile)) {
  const report = JSON.parse(readFileSync(resultsFile, 'utf8'));
  const tests = countRuns(report.results.tests);
  summarise(resultsSummary(tests, exitCode));
  record({ status: 'ran', selection, tests, exitCode });
}

process.exit(exitCode);
