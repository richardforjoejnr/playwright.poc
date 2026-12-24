import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import { addHistoryRow, HISTORY_MARKER, type HistoryEntry, historyRow, MAX_HISTORY_ROWS } from './history';

const devicesSpec = 'tests/Inventory/Inventory.spec.ts';
const selection = { tags: ['@cart'], locations: [`${devicesSpec}:12`], repeatEach: 20 };

const entry = (overrides: Partial<HistoryEntry>): HistoryEntry => ({
  finishedAt: new Date('2026-10-10T12:52:31.000Z'),
  repository: 'example-org/playwright.poc',
  sha: '9c82075aa11bb22cc33dd44ee55ff66778899001',
  trigger: 'synchronize',
  runUrl: 'https://github.com/runs/1',
  jobStatus: 'success',
  result: undefined,
  ...overrides,
});

const cells = (row: string) =>
  row
    .slice(2, -2)
    .split(/(?<!\\) \| /)
    .map(text => text.trim());

describe('historyRow', () => {
  it('records when, which commit, why, what and how often a run repeated, and that every run passed', () => {
    const row = historyRow(
      entry({
        result: {
          status: 'ran',
          selection,
          tests: [{ file: devicesSpec, title: 'Pages', passed: 20, failed: 0 }],
          exitCode: 0,
        },
      }),
    );
    assert.deepEqual(cells(row), [
      '2026-10-10 12:52',
      '[`9c82075`](https://github.com/example-org/playwright.poc/commit/9c82075aa11bb22cc33dd44ee55ff66778899001)',
      'push',
      `\`@cart\` \`${devicesSpec}:12\``,
      '20',
      '✅ All 20 runs passed · [run](https://github.com/runs/1)',
    ]);
  });

  it('names the tests that failed, with how often', () => {
    const tests = [
      { file: devicesSpec, title: 'Filters | combined', passed: 18, failed: 2 },
      { file: devicesSpec, title: 'Pages', passed: 19, failed: 1 },
      { file: devicesSpec, title: 'Groups', passed: 19, failed: 1 },
      { file: devicesSpec, title: 'Auth', passed: 19, failed: 1 },
      { file: devicesSpec, title: 'Removed', passed: 20, failed: 0 },
    ];
    const result = cells(historyRow(entry({ result: { status: 'ran', selection, tests, exitCode: 1 } })))[5] ?? '';
    assert.equal(
      result,
      '❌ 5 of 100 runs failed: `Inventory.spec.ts` › Filters \\| combined (2), `Inventory.spec.ts` › Pages (1), `Inventory.spec.ts` › Groups (1), and 1 more · [run](https://github.com/runs/1)',
    );
  });

  it('shows a whole-suite run', () => {
    const row = historyRow(
      entry({
        trigger: 'labeled',
        result: { status: 'ran', selection: { tags: [], locations: [], repeatEach: 5 }, tests: [], exitCode: 0 },
      }),
    );
    assert.deepEqual(cells(row).slice(2, 5), ['label added', 'whole suite', '5']);
  });

  it('shows a run in which no test ran as a failure', () => {
    const result = cells(historyRow(entry({ result: { status: 'ran', selection, tests: [], exitCode: 1 } })))[5] ?? '';
    assert.equal(result, '❌ No tests ran (Playwright exited with code 1) · [run](https://github.com/runs/1)');
  });

  it('shows a run whose tests all passed but Playwright failed as a failure', () => {
    const tests = [{ file: devicesSpec, title: 'Pages', passed: 20, failed: 0 }];
    const result = cells(historyRow(entry({ result: { status: 'ran', selection, tests, exitCode: 1 } })))[5] ?? '';
    assert.equal(result, '❌ All 20 runs passed, but Playwright exited with code 1 · [run](https://github.com/runs/1)');
  });

  it('shows why a selection was refused', () => {
    const row = historyRow(entry({ trigger: 'edited', result: { status: 'refused', reason: 'Line 2: "x"' } }));
    assert.deepEqual(cells(row).slice(2), [
      'description edited',
      '–',
      '–',
      '⛔ Not run: Line 2: "x" · [run](https://github.com/runs/1)',
    ]);
  });

  it('shows a run that stopped, using what it recorded and the job status', () => {
    const started = { status: 'started' as const, selection };
    assert.match(
      cells(historyRow(entry({ jobStatus: 'cancelled', result: started })))[5] ?? '',
      /^⏹ Cancelled during the tests/,
    );
    assert.match(cells(historyRow(entry({ jobStatus: 'cancelled' })))[5] ?? '', /^⏹ Cancelled before the tests/);
    assert.match(
      cells(historyRow(entry({ jobStatus: 'failure', result: started })))[5] ?? '',
      /^❌ Stopped during the tests/,
    );
    assert.match(cells(historyRow(entry({ jobStatus: 'failure' })))[5] ?? '', /^❌ Failed before the tests/);
    assert.equal(cells(historyRow(entry({ jobStatus: 'cancelled', result: started })))[4] ?? '', '20');
  });
});

describe('addHistoryRow', () => {
  it('starts the comment with the marker and a table', () => {
    const body = addHistoryRow(undefined, '| first |');
    assert.ok(body.startsWith(HISTORY_MARKER));
    assert.deepEqual(body.split('\n').slice(-3), [
      '| Finished (UTC) | Commit | Trigger | Tests | Runs of each | Result |',
      '| --- | --- | --- | --- | ---: | --- |',
      '| first |',
    ]);
  });

  it('puts the newest run first and keeps the earlier ones', () => {
    const body = addHistoryRow(addHistoryRow(undefined, '| first |'), '| second |');
    assert.deepEqual(body.split('\n').slice(-2), ['| second |', '| first |']);
  });

  it(`keeps the newest ${MAX_HISTORY_ROWS} runs`, () => {
    let body: string | undefined;
    for (let run = 1; run <= MAX_HISTORY_ROWS + 5; run++) body = addHistoryRow(body, `| run ${run} |`);
    const rows = (body as string).split('\n').filter(line => line.startsWith('| run '));
    assert.equal(rows.length, MAX_HISTORY_ROWS);
    assert.deepEqual([rows[0], rows.at(-1)], [`| run ${MAX_HISTORY_ROWS + 5} |`, '| run 6 |']);
  });
});
