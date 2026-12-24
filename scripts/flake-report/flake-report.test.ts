import assert from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import AdmZip from 'adm-zip';
import { describe, test } from 'vitest';

import { aggregate, testResults } from './aggregate';
import {
  type Attempt,
  artifactsByAttempt,
  attemptsRun,
  type CtrfTest,
  collect,
  type GitHub,
  type Job,
  type Run,
  rateLimitWaitMs,
} from './collect';
import { History, type WeekReport } from './history';
import { slackPayload } from './render';
import { resolveSources, type Source } from './sources';

const appRepo: Source = {
  scope: 'callers',
  label: 'web-app',
  repo: 'example-org/web-app',
  workflow: 'e2e.yml',
  job: /Run Playwright tests$/,
};
const daily: Source = {
  scope: 'suite',
  label: 'PR and main',
  repo: 'example-org/playwright.poc',
  workflow: 'playwright.yml',
  job: /^Merge reports$/,
};

const ctrfTest = (name: string, status: string, flaky = false): CtrfTest => ({
  name,
  status,
  flaky,
  suite: `chromium > Login/${name}.spec.ts > Login`,
});

const attempt = (number: number, conclusion: string, tests: CtrfTest[] | null): Attempt => ({
  attempt: number,
  conclusion,
  results: tests && { results: { tests } },
  expired: false,
  unreadable: false,
});

/** A week in which 10 caller runs ran, `runsWithFlake` of them with a flaky test */
const week = (monday: string, runsWithFlake: number, tests: string[] = []): WeekReport => {
  const scope = aggregate([], 'callers', null);
  scope.totals.runs = 10;
  scope.totals.runsWithFlake = runsWithFlake;
  scope.tests = tests.map(key => ({
    key,
    file: `Login/${key}.spec.ts`,
    name: key,
    flakes: 1,
    rerunFlakes: 0,
    runs: 1,
  }));
  return {
    week: monday,
    from: '',
    to: '',
    generatedAt: '',
    scopes: { callers: scope, suite: aggregate([], 'suite', null) },
  };
};

let nextRunId = 1;
const run = (attempts: Attempt[], options: Partial<Run> = {}): Run => ({
  source: appRepo,
  id: nextRunId++,
  url: 'https://github.com/example-org/web-app/actions/runs/1',
  branch: 'main',
  event: 'push',
  dependabot: false,
  attempts,
  ...options,
});

describe('testResults', () => {
  test('a test that passed on a retry flaked', () => {
    const results = testResults({ results: { tests: [ctrfTest('a', 'passed', true), ctrfTest('b', 'passed')] } });
    assert.deepStrictEqual([...results.flaky].length, 1);
    assert.strictEqual(results.ran.size, 2);
  });

  test('the same test with different tags or projects is one test', () => {
    const results = testResults({
      results: {
        tests: [
          { name: 'a @regression', status: 'passed', suite: 'chromium > Login/a.spec.ts > Login @mds' },
          { name: 'a', status: 'failed', suite: 'disruptive > Login/a.spec.ts > Login @mds @docker-only' },
        ],
      },
    });
    assert.deepStrictEqual([...results.flaky], ['Login/a.spec.ts > Login > a']);
  });

  test('a repeated test that both passed and failed flaked, one that never passed failed', () => {
    const results = testResults({
      results: {
        tests: [
          ctrfTest('a', 'passed'),
          ctrfTest('a', 'failed'),
          ctrfTest('b', 'failed'),
          ctrfTest('b', 'failed'),
          ctrfTest('c', 'skipped'),
        ],
      },
    });
    assert.deepStrictEqual([...results.flaky], ['Login/a.spec.ts > Login > a']);
    assert.deepStrictEqual([...results.failed], ['Login/b.spec.ts > Login > b']);
    assert.strictEqual(results.ran.size, 2);
  });
});

describe('aggregate', () => {
  test('counts runs with a flaky test and the flake events in them', () => {
    const report = aggregate(
      [
        run([attempt(1, 'success', [ctrfTest('a', 'passed', true), ctrfTest('b', 'passed', true)])]),
        run([attempt(1, 'success', [ctrfTest('a', 'passed'), ctrfTest('b', 'passed')])]),
      ],
      'callers',
      null,
    );
    assert.strictEqual(report.totals.runs, 2);
    assert.strictEqual(report.totals.runsWithFlake, 1);
    assert.strictEqual(report.totals.flakeEvents, 2);
    assert.deepStrictEqual(
      report.tests.map(({ name, flakes, runs }) => ({ name, flakes, runs })),
      [
        { name: 'a', flakes: 1, runs: 2 },
        { name: 'b', flakes: 1, runs: 2 },
      ],
    );
  });

  test('a failure that a re-run turned green is a flake', () => {
    const report = aggregate(
      [
        run([
          attempt(1, 'failure', [ctrfTest('a', 'failed'), ctrfTest('b', 'passed')]),
          attempt(2, 'success', [ctrfTest('a', 'passed'), ctrfTest('b', 'passed')]),
        ]),
      ],
      'callers',
      null,
    );
    assert.strictEqual(report.totals.failedRuns, 1);
    assert.strictEqual(report.totals.rescuedRuns, 1);
    assert.strictEqual(report.totals.flakeEvents, 1);
    assert.strictEqual(report.totals.rerunFlakeEvents, 1);
    assert.strictEqual(report.totals.runsWithFlake, 1);
    assert.strictEqual(report.totals.runsWithHardFailure, 0);
    assert.deepStrictEqual(
      report.tests.map(({ name, flakes, rerunFlakes, runs }) => ({ name, flakes, rerunFlakes, runs })),
      [{ name: 'a', flakes: 1, rerunFlakes: 1, runs: 2 }],
    );
    assert.deepStrictEqual(
      report.runs.map(({ attempt, outcome, rescued }) => ({ attempt, outcome, rescued })),
      [
        { attempt: 1, outcome: 'failed', rescued: true },
        { attempt: 2, outcome: 'passed', rescued: false },
      ],
    );
  });

  test('every failed attempt before a green one is a run with a flaky test', () => {
    const report = aggregate(
      [
        run([
          attempt(1, 'failure', [ctrfTest('a', 'failed')]),
          attempt(2, 'failure', [ctrfTest('a', 'failed')]),
          attempt(3, 'success', [ctrfTest('a', 'passed')]),
        ]),
      ],
      'callers',
      null,
    );
    assert.strictEqual(report.totals.runs, 3);
    assert.strictEqual(report.totals.runsWithFlake, 2);
    assert.strictEqual(report.totals.flakeEvents, 2);
    assert.strictEqual(report.totals.runsWithHardFailure, 0);
  });

  test('a failure that failed again on re-run is not a flake', () => {
    const report = aggregate(
      [run([attempt(1, 'failure', [ctrfTest('a', 'failed')]), attempt(2, 'failure', [ctrfTest('a', 'failed')])])],
      'callers',
      null,
    );
    assert.strictEqual(report.totals.failedRuns, 1);
    assert.strictEqual(report.totals.rescuedRuns, 0);
    assert.strictEqual(report.totals.flakeEvents, 0);
    assert.strictEqual(report.tests.length, 0);
  });

  test('a failed attempt with no failed tests failed outside the tests, and a green re-run of it is not a flake', () => {
    const report = aggregate(
      [run([attempt(1, 'failure', null), attempt(2, 'success', [ctrfTest('a', 'passed')])])],
      'callers',
      null,
    );
    assert.strictEqual(report.totals.failedOutsideTests, 1);
    assert.strictEqual(report.totals.runs, 1);
    assert.strictEqual(report.totals.failedRuns, 0);
    assert.strictEqual(report.totals.flakeEvents, 0);
  });

  test('Dependabot runs are counted but left out of the rates', () => {
    const report = aggregate(
      [run([attempt(1, 'success', [ctrfTest('a', 'passed', true)])], { dependabot: true })],
      'callers',
      null,
    );
    assert.strictEqual(report.totals.dependabotRuns, 1);
    assert.strictEqual(report.totals.runs, 0);
    assert.strictEqual(report.totals.flakeEvents, 0);
    assert.strictEqual(report.tests.length, 0);
  });

  test('keeps the callers and the test suite apart, and splits each by source', () => {
    const runs = [
      run([attempt(1, 'success', [ctrfTest('a', 'passed', true)])]),
      run([attempt(1, 'success', [ctrfTest('a', 'passed')])], { source: daily }),
    ];
    const callers = aggregate(runs, 'callers', null);
    const suite = aggregate(runs, 'suite', null);
    assert.deepStrictEqual(Object.keys(callers.bySource), ['web-app']);
    assert.deepStrictEqual(Object.keys(suite.bySource), [daily.label]);
    assert.strictEqual(callers.totals.runsWithFlake, 1);
    assert.strictEqual(suite.totals.runsWithFlake, 0);
  });

  test('a cancelled attempt is not counted, even with results', () => {
    const report = aggregate(
      [
        run([
          attempt(1, 'cancelled', [ctrfTest('a', 'failed'), ctrfTest('b', 'passed', true)]),
          attempt(2, 'success', [ctrfTest('a', 'passed'), ctrfTest('b', 'passed')]),
        ]),
      ],
      'callers',
      null,
    );
    assert.deepStrictEqual(report.totals, {
      runs: 1,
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
    assert.strictEqual(report.tests.length, 0);
    assert.deepStrictEqual(
      report.runs.map(({ attempt, outcome }) => ({ attempt, outcome })),
      [
        { attempt: 1, outcome: 'cancelled' },
        { attempt: 2, outcome: 'passed' },
      ],
    );
  });

  test('a failed attempt whose results GitHub deleted is expired, not a failure outside the tests', () => {
    const report = aggregate(
      [run([{ attempt: 1, conclusion: 'failure', results: null, expired: true, unreadable: false }])],
      'callers',
      null,
    );
    assert.deepStrictEqual(
      report.runs.map(({ outcome }) => outcome),
      ['expired'],
    );
    assert.strictEqual(report.totals.failedOutsideTests, 0);
    assert.strictEqual(report.totals.failedRuns, 0);
    assert.strictEqual(report.totals.runs, 0);
  });

  test('an attempt whose results could not be read is counted as unreadable and left out of the rate', () => {
    const report = aggregate(
      [
        run([
          { attempt: 1, conclusion: 'failure', results: null, expired: false, unreadable: true },
          attempt(2, 'success', [ctrfTest('a', 'passed')]),
        ]),
      ],
      'callers',
      null,
    );
    assert.deepStrictEqual(
      report.runs.map(({ outcome }) => outcome),
      ['unreadable', 'passed'],
    );
    assert.deepStrictEqual(report.totals, {
      runs: 1,
      runsWithFlake: 0,
      flakeEvents: 0,
      rerunFlakeEvents: 0,
      runsWithHardFailure: 0,
      failedRuns: 0,
      rescuedRuns: 0,
      failedOutsideTests: 0,
      dependabotRuns: 0,
      unreadable: 1,
    });
  });

  test('lists tests that flaked for the first time', () => {
    const runs = [run([attempt(1, 'success', [ctrfTest('a', 'passed', true), ctrfTest('b', 'passed', true)])])];
    const earlier = new Set(['Login/a.spec.ts > Login > a']);
    assert.deepStrictEqual(aggregate(runs, 'callers', earlier).firstTime, ['Login/b.spec.ts > Login > b']);
    assert.strictEqual(aggregate(runs, 'callers', null).firstTime, null);
  });
});

describe('matching artifacts to attempts', () => {
  const job = (run_attempt: number, started_at: string, completed_at: string): Job => ({
    run_attempt,
    name: 'E2E Tests (Playwright) / Run Playwright tests',
    conclusion: 'failure',
    started_at,
    completed_at,
  });
  const artifact = (id: number, created_at: string) => ({ id, created_at, expired: false, archive_download_url: '' });

  test('each artifact goes to the attempt that was running when it was created', () => {
    const jobs = [
      job(1, '2026-10-26T10:00:00Z', '2026-10-26T10:20:00Z'),
      job(2, '2026-10-26T11:00:00Z', '2026-10-26T11:20:00Z'),
    ];
    const matched = artifactsByAttempt(jobs, [
      artifact(20, '2026-10-26T11:19:00Z'),
      artifact(10, '2026-10-26T10:19:00Z'),
    ]);
    assert.strictEqual(matched.get(1)?.id, 10);
    assert.strictEqual(matched.get(2)?.id, 20);
  });

  test('an artifact created up to a minute after its job completed still belongs to it', () => {
    const jobs = [job(1, '2026-10-26T10:00:00Z', '2026-10-26T10:20:00Z')];
    const matched = artifactsByAttempt(jobs, [artifact(10, '2026-10-26T10:20:59Z')]);
    assert.strictEqual(matched.get(1)?.id, 10);
    assert.strictEqual(artifactsByAttempt(jobs, [artifact(11, '2026-10-26T10:21:01Z')]).size, 0);
  });

  test('a job that a re-run of other jobs only copied is not another attempt', () => {
    const jobs = attemptsRun([
      job(2, '2026-10-26T10:00:00Z', '2026-10-26T10:20:00Z'),
      job(1, '2026-10-26T10:00:00Z', '2026-10-26T10:20:00Z'),
    ]);
    assert.deepStrictEqual(
      jobs.map(({ run_attempt }) => run_attempt),
      [1],
    );
  });
});

describe('collect', () => {
  test('an artifact that cannot be downloaded makes its attempt unreadable, and the other attempts are still read', async () => {
    const report = { results: { tests: [ctrfTest('a', 'passed')] } };
    const zip = new AdmZip();
    zip.addFile('ctrf-report.json', Buffer.from(JSON.stringify(report)));
    const job = (run_attempt: number, conclusion: string, started_at: string, completed_at: string): Job => ({
      run_attempt,
      name: 'E2E Tests (Playwright) / Run Playwright tests',
      conclusion,
      started_at,
      completed_at,
    });
    const github = {
      calls: 0,
      paginate: async (path: string) => {
        if (path.includes('/workflows/')) {
          return [
            {
              id: 7,
              html_url: 'https://github.com/example-org/web-app/actions/runs/7',
              head_branch: 'main',
              event: 'push',
              actor: { login: 'someone' },
            },
          ];
        }
        if (path.includes('/jobs')) {
          return [
            job(1, 'failure', '2026-10-26T10:00:00Z', '2026-10-26T10:20:00Z'),
            job(2, 'success', '2026-10-26T11:00:00Z', '2026-10-26T11:20:00Z'),
          ];
        }
        return [
          { id: 1, created_at: '2026-10-26T10:19:00Z', expired: false, archive_download_url: 'gone' },
          { id: 2, created_at: '2026-10-26T11:19:00Z', expired: false, archive_download_url: 'present' },
        ];
      },
      download: async (url: string) => {
        if (url === 'gone') throw new Error('Download of gone failed: 404');
        return zip.toBuffer();
      },
    } as unknown as GitHub;

    const runs = await collect(github, [appRepo], new Date('2026-10-26'), new Date('2026-11-02'));

    assert.deepStrictEqual(runs[0]?.attempts, [
      { attempt: 1, conclusion: 'failure', results: null, expired: false, unreadable: true },
      { attempt: 2, conclusion: 'success', results: report, expired: false, unreadable: false },
    ]);
  });
});

describe('rateLimitWaitMs', () => {
  const response = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers });

  test('waits until the hourly limit resets', () => {
    const now = Date.parse('2026-11-03T10:00:00Z');
    const reset = String(now / 1000 + 300);
    assert.strictEqual(
      rateLimitWaitMs(response(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }), now),
      301_000,
    );
  });

  test('waits as long as a secondary limit asks', () => {
    assert.strictEqual(rateLimitWaitMs(response(429, { 'retry-after': '60' })), 60_000);
  });

  test('does not wait on a 403 that is not rate limiting, or on success', () => {
    assert.strictEqual(rateLimitWaitMs(response(403, { 'x-ratelimit-remaining': '4000' })), null);
    assert.strictEqual(rateLimitWaitMs(response(200)), null);
  });
});

describe('History', () => {
  test('gives the trend up to a week and the tests that flaked before it', () => {
    const history = new History();
    history.add(week('2026-10-12', 3, ['a']));
    history.add(week('2026-10-19', 2, ['b']));
    history.add(week('2026-10-26', 1, ['c']));
    assert.deepStrictEqual(
      history.trend('2026-10-19', 'callers').map(({ week, totals }) => [week, totals.runsWithFlake]),
      [
        ['2026-10-12', 3],
        ['2026-10-19', 2],
      ],
    );
    assert.deepStrictEqual([...(history.earlierFlakes('2026-10-26', 'callers') ?? [])], ['a', 'b']);
    assert.strictEqual(history.earlierFlakes('2026-10-12', 'callers'), null);
  });

  test('writes each week to its own file and rebuilds summary.csv in week order', () => {
    const dir = mkdtempSync(join(tmpdir(), 'flake-history-'));
    try {
      const history = new History(dir);
      history.add(week('2026-10-26', 1));
      history.add(week('2026-10-19', 3));
      history.add(week('2026-10-26', 2));

      assert.ok(existsSync(join(dir, 'weeks', '2026-10-19.json')));
      assert.strictEqual(new History(dir).trend('2026-10-26', 'callers').at(-1)?.totals.runsWithFlake, 2);
      assert.strictEqual(
        readFileSync(join(dir, 'summary.csv'), 'utf8'),
        [
          'week,scope,runs,runsWithFlake,flakeEvents,rerunFlakeEvents,runsWithHardFailure,failedRuns,rescuedRuns,failedOutsideTests,dependabotRuns,unreadable',
          '2026-10-19,callers,10,3,0,0,0,0,0,0,0,0',
          '2026-10-19,suite,0,0,0,0,0,0,0,0,0,0',
          '2026-10-26,callers,10,2,0,0,0,0,0,0,0,0',
          '2026-10-26,suite,0,0,0,0,0,0,0,0,0,0',
          '',
        ].join('\n'),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('slackPayload', () => {
  const payloadFor = (weeks: WeekReport[]) => {
    const history = new History();
    for (const report of weeks) history.add(report);
    const current = weeks.at(-1) as WeekReport;
    const trends = {
      callers: history.trend(current.week, 'callers'),
      suite: history.trend(current.week, 'suite'),
    };
    return slackPayload(current, trends, 'C123', 'https://github.com/example-org/run/1');
  };
  const callersLine = (weeks: WeekReport[]) => payloadFor(weeks).text.split('\n')[2];

  test('gives the rate, its change from last week and the most flaky tests', () => {
    const payload = payloadFor([week('2026-10-19', 3, ['a']), week('2026-10-26', 1, ['b'])]);
    const text = [
      '*Playwright flakes, week of 26 Oct*',
      '',
      '*Caller repos:* 10% of runs had a flaky test (1 of 10), down 20 points from 30% last week.',
      'Trend: 19 Oct: 30% → 26 Oct: 10%',
      'Re-runs turned 0 of 0 failed runs green.',
      'Most flaky tests:',
      '1. Login/b.spec.ts › b: 1 (100% of runs)',
      '',
      '*Test suite:* n/a of runs had a flaky test (0 of 0). Trend: 19 Oct: n/a → 26 Oct: n/a',
      '',
      '<https://github.com/example-org/run/1|Full report>',
    ].join('\n');
    assert.deepStrictEqual(payload, {
      channel: 'C123',
      text,
      blocks: [{ type: 'section', text: { type: 'mrkdwn', text } }],
    });
  });

  test('a rise is up, an equal rate is level, and a first week has no change', () => {
    assert.strictEqual(
      callersLine([week('2026-10-19', 1), week('2026-10-26', 3)]),
      '*Caller repos:* 30% of runs had a flaky test (3 of 10), up 20 points from 10% last week.',
    );
    assert.strictEqual(
      callersLine([week('2026-10-19', 2), week('2026-10-26', 2)]),
      '*Caller repos:* 20% of runs had a flaky test (2 of 10), level with last week (20%).',
    );
    assert.strictEqual(callersLine([week('2026-10-26', 2)]), '*Caller repos:* 20% of runs had a flaky test (2 of 10).');
  });
});

describe('resolveSources', () => {
  test("defaults to this repo's PR and main workflow", () => {
    assert.deepStrictEqual(resolveSources({ GITHUB_REPOSITORY: 'me/repo' }), [
      { scope: 'suite', label: 'PR and main', repo: 'me/repo', workflow: 'playwright.yml', job: /^Merge reports$/ },
    ]);
  });

  test('reads FLAKE_REPORT_SOURCES, with job as a pattern', () => {
    const [source] = resolveSources({
      FLAKE_REPORT_SOURCES: JSON.stringify([
        { scope: 'callers', label: 'app', repo: 'me/app', workflow: 'e2e.yml', job: 'e2e$' },
      ]),
    });
    assert.ok(source?.job.test('run e2e'));
    assert.strictEqual(source?.repo, 'me/app');
  });

  test('refuses a repo that is not owner/name, an empty list, and no repo at all', () => {
    const one = (repo: string) => JSON.stringify([{ scope: 'suite', label: 'x', repo, workflow: 'w', job: 'j' }]);
    assert.throws(() => resolveSources({ FLAKE_REPORT_SOURCES: one('../etc') }), /owner\/name/);
    assert.throws(() => resolveSources({ FLAKE_REPORT_SOURCES: '[]' }), /non-empty/);
    assert.throws(() => resolveSources({}), /GITHUB_REPOSITORY/);
  });
});
