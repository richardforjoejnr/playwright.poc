import type { Attempt, CtrfReport, CtrfTest, Run } from './collect';
import type { Scope } from './sources';

export interface Totals {
  /** Attempts that finished and uploaded results with at least one test run. A cancelled attempt is not counted. */
  runs: number;
  /** Runs with a test that failed and then passed, on a retry, in another repetition or in a later attempt */
  runsWithFlake: number;
  /** Tests that flaked within a run, plus tests a re-run turned green */
  flakeEvents: number;
  rerunFlakeEvents: number;
  /** Runs with a test that failed on every retry and repetition, and no later attempt turned green */
  runsWithHardFailure: number;
  /** Workflow runs with an attempt that failed on tests */
  failedRuns: number;
  /** Of those, the ones a later attempt turned green */
  rescuedRuns: number;
  /** Failed attempts with no failed test: the services under test did not start, or a step after the tests failed */
  failedOutsideTests: number;
  /** Attempts started by Dependabot, which are left out of every other figure */
  dependabotRuns: number;
  /** Attempts whose results could not be downloaded or read, which are left out of every other figure */
  unreadable: number;
}

export interface TestRow {
  key: string;
  file: string;
  name: string;
  flakes: number;
  rerunFlakes: number;
  /** Runs the test ran in */
  runs: number;
}

export type Outcome =
  'passed' | 'flaky' | 'failed' | 'failed-outside-tests' | 'no-results' | 'expired' | 'unreadable' | 'cancelled';

export interface RunRow {
  source: string;
  runId: number;
  attempt: number;
  url: string;
  branch: string;
  event: string;
  dependabot: boolean;
  outcome: Outcome;
  flaky: string[];
  failed: string[];
  /** The tests failed, and a later attempt of the same run passed */
  rescued: boolean;
  versions?: Record<string, string>;
}

export interface ScopeReport {
  totals: Totals;
  bySource: Record<string, Totals>;
  /** Tests that flaked this week, most flakes first */
  tests: TestRow[];
  /** Keys of tests that flaked this week and in no earlier week, or null with no earlier weeks to compare */
  firstTime: string[] | null;
  runs: RunRow[];
}

interface TestResults {
  ran: Map<string, CtrfTest>;
  flaky: Set<string>;
  failed: Set<string>;
}

const emptyTotals = (): Totals => ({
  runs: 0,
  runsWithFlake: 0,
  flakeEvents: 0,
  rerunFlakeEvents: 0,
  runsWithHardFailure: 0,
  failedRuns: 0,
  rescuedRuns: 0,
  failedOutsideTests: 0,
  dependabotRuns: 0,
  unreadable: 0,
});

/** Branches add and remove tags in titles, so they would split one test into several */
const withoutTags = (title: string) => title.replace(/\s*@[\w-]+/g, '').trim();

/** The file, describe blocks and title. `suite` starts with the project name, which is left out. */
function titlePath(test: CtrfTest) {
  const [, ...path] = test.suite?.split(' > ') ?? ['', test.filePath?.replace(/^.*?\/tests\//, '') ?? ''];
  return [...path, test.name].map(withoutTags);
}

export function testKey(test: CtrfTest) {
  return titlePath(test).join(' > ');
}

function describeTest(test: CtrfTest) {
  const path = titlePath(test);
  return { file: path[0] ?? '', name: path.at(-1) ?? '' };
}

/**
 * Repeat runs list each repetition as its own entry, so a test flaked if any entry is marked flaky (passed on a retry)
 * or its entries both passed and failed. It failed if it never passed.
 */
export function testResults(report: CtrfReport): TestResults {
  const statuses = new Map<string, { test: CtrfTest; passed: boolean; failed: boolean; flaky: boolean }>();
  for (const test of report.results.tests) {
    if (test.status !== 'passed' && test.status !== 'failed') continue;
    const key = testKey(test);
    const status = statuses.get(key) ?? { test, passed: false, failed: false, flaky: false };
    status.passed ||= test.status === 'passed';
    status.failed ||= test.status === 'failed';
    status.flaky ||= Boolean(test.flaky);
    statuses.set(key, status);
  }
  const results: TestResults = { ran: new Map(), flaky: new Set(), failed: new Set() };
  for (const [key, { test, passed, failed, flaky }] of statuses) {
    results.ran.set(key, test);
    if (flaky || (passed && failed)) results.flaky.add(key);
    else if (failed) results.failed.add(key);
  }
  return results;
}

function outcomeOf(attempt: Attempt, results: TestResults | null): Outcome {
  if (attempt.conclusion === 'cancelled') return 'cancelled';
  if (attempt.expired) return 'expired';
  if (attempt.unreadable) return 'unreadable';
  if (results?.failed.size) return 'failed';
  if (attempt.conclusion === 'failure') return 'failed-outside-tests';
  if (!results?.ran.size) return 'no-results';
  return results.flaky.size ? 'flaky' : 'passed';
}

export function aggregate(runs: Run[], scope: Scope, earlierFlakes: Set<string> | null): ScopeReport {
  const totals = emptyTotals();
  const bySource: Record<string, Totals> = {};
  const tests = new Map<string, TestRow>();
  const rows: RunRow[] = [];

  for (const run of runs.filter(({ source }) => source.scope === scope)) {
    const sourceTotals = bySource[run.source.label] ?? emptyTotals();
    bySource[run.source.label] = sourceTotals;
    const add = (field: keyof Totals, amount = 1) => {
      totals[field] += amount;
      sourceTotals[field] += amount;
    };

    const attempts = run.attempts
      .map(attempt => {
        const results = attempt.results ? testResults(attempt.results) : null;
        return { attempt, results, outcome: outcomeOf(attempt, results) };
      })
      .sort((a, b) => a.attempt.attempt - b.attempt.attempt);

    let runRescued = false;
    for (const [index, { attempt, results, outcome }] of attempts.entries()) {
      const rescued =
        outcome === 'failed' &&
        attempts.slice(index + 1).some(later => later.outcome === 'passed' || later.outcome === 'flaky');
      rows.push({
        source: run.source.label,
        runId: run.id,
        attempt: attempt.attempt,
        url: `${run.url}/attempts/${attempt.attempt}`,
        branch: run.branch,
        event: run.event,
        dependabot: run.dependabot,
        outcome,
        flaky: [...(results?.flaky ?? [])],
        failed: [...(results?.failed ?? [])],
        rescued,
        versions: attempt.results?.results.environment?.extra?.versions,
      });
      runRescued ||= rescued;

      if (run.dependabot) {
        if (outcome !== 'cancelled' && outcome !== 'no-results') add('dependabotRuns');
        continue;
      }
      if (outcome === 'failed-outside-tests') add('failedOutsideTests');
      if (outcome === 'unreadable') add('unreadable');
      // A run cancelled part-way, usually by a newer push to the same branch, ran only some of the tests
      if (outcome === 'cancelled' || !results?.ran.size) continue;

      add('runs');
      if (results.flaky.size || rescued) add('runsWithFlake');
      if (results.failed.size && !rescued) add('runsWithHardFailure');
      add('flakeEvents', results.flaky.size);
      if (rescued) {
        add('flakeEvents', results.failed.size);
        add('rerunFlakeEvents', results.failed.size);
      }

      for (const [key, test] of results.ran) {
        const row = tests.get(key) ?? { key, ...describeTest(test), flakes: 0, rerunFlakes: 0, runs: 0 };
        row.runs++;
        if (results.flaky.has(key)) row.flakes++;
        if (rescued && results.failed.has(key)) {
          row.flakes++;
          row.rerunFlakes++;
        }
        tests.set(key, row);
      }
    }

    if (!run.dependabot && attempts.some(({ outcome }) => outcome === 'failed')) {
      add('failedRuns');
      if (runRescued) add('rescuedRuns');
    }
  }

  const flaked = [...tests.values()]
    .filter(test => test.flakes > 0)
    .sort((a, b) => b.flakes - a.flakes || b.runs - a.runs);
  return {
    totals,
    bySource,
    tests: flaked,
    firstTime: earlierFlakes && flaked.filter(test => !earlierFlakes.has(test.key)).map(test => test.key),
    runs: rows,
  };
}
