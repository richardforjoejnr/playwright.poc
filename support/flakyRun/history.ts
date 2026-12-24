import type { FlakySelection, RepeatedTest } from '.';

/** Marks the PR comment that holds the history, so each run finds and updates the same comment. */
export const HISTORY_MARKER = '<!-- flakiness-check-history -->';

/** Where scripts/flaky-run.command.ts records its outcome for the history. */
export const FLAKY_RESULT_FILE = 'flaky-result.json';

/** Rows kept in the comment; older ones are dropped to stay well under GitHub's comment size limit. */
export const MAX_HISTORY_ROWS = 100;

/**
 * What a flakiness run recorded for its history row. `started` is written before the tests run, so a run cancelled
 * part-way still shows its selection.
 */
export type FlakyRunResult =
  | { status: 'refused'; reason: string }
  | { status: 'started'; selection: FlakySelection }
  | { status: 'ran'; selection: FlakySelection; tests: RepeatedTest[]; exitCode: number };

export type HistoryEntry = {
  finishedAt: Date;
  repository: string;
  sha: string;
  /** The `pull_request` event's action, e.g. `synchronize`. */
  trigger: string;
  runUrl: string;
  /** The job's status, used when the run recorded no result. */
  jobStatus: string;
  result: FlakyRunResult | undefined;
};

const TRIGGERS: Record<string, string> = {
  labeled: 'label added',
  synchronize: 'push',
  edited: 'description edited',
  opened: 'PR opened',
  reopened: 'PR reopened',
  ready_for_review: 'ready for review',
};

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

function selectionCell(selection: FlakySelection): string {
  const entries = [...selection.tags, ...selection.locations];
  return entries.length ? entries.map(entry => `\`${entry}\``).join(' ') : 'whole suite';
}

function resultCell(entry: HistoryEntry): string {
  const { result, jobStatus } = entry;
  if (result?.status === 'refused') return `⛔ Not run: ${result.reason}`;
  if (result?.status === 'ran') {
    const runs = result.tests.reduce((total, test) => total + test.passed + test.failed, 0);
    const failing = result.tests.filter(test => test.failed > 0);
    if (!runs) return `❌ No tests ran (Playwright exited with code ${result.exitCode})`;
    if (!failing.length) {
      return result.exitCode === 0
        ? `✅ All ${runs} runs passed`
        : `❌ All ${runs} runs passed, but Playwright exited with code ${result.exitCode}`;
    }
    const failures = failing.reduce((total, test) => total + test.failed, 0);
    const shown = failing
      .slice(0, 3)
      .map(test => `\`${test.file.split('/').pop()}\` › ${test.title} (${test.failed})`)
      .join(', ');
    const more = failing.length > 3 ? `, and ${failing.length - 3} more` : '';
    return `❌ ${failures} of ${runs} runs failed: ${shown}${more}`;
  }
  if (jobStatus === 'cancelled') return result ? '⏹ Cancelled during the tests' : '⏹ Cancelled before the tests';
  return result ? '❌ Stopped during the tests' : '❌ Failed before the tests';
}

/** One table row: when, which commit, why it ran, what it repeated, how often, and the result. */
export function historyRow(entry: HistoryEntry): string {
  const when = entry.finishedAt.toISOString().slice(0, 16).replace('T', ' ');
  const commit = `[\`${entry.sha.slice(0, 7)}\`](https://github.com/${entry.repository}/commit/${entry.sha})`;
  const trigger = TRIGGERS[entry.trigger] ?? entry.trigger;
  const selection = entry.result && entry.result.status !== 'refused' ? entry.result.selection : undefined;
  return `| ${[
    when,
    commit,
    cell(trigger),
    selection ? cell(selectionCell(selection)) : '–',
    selection ? String(selection.repeatEach) : '–',
    `${cell(resultCell(entry))} · [run](${entry.runUrl})`,
  ].join(' | ')} |`;
}

const HEADER = [
  HISTORY_MARKER,
  '### Flakiness check history',
  '',
  'Every run of the Playwright Flakyness check on this PR, newest first. Each test runs the given number of times with retries off.',
  '',
  '| Finished (UTC) | Commit | Trigger | Tests | Runs of each | Result |',
  '| --- | --- | --- | --- | ---: | --- |',
];

/** The comment with `row` added at the top of the table. `existing` is the current comment body, if there is one. */
export function addHistoryRow(existing: string | undefined, row: string): string {
  const previousRows = (existing ?? '').split(/\r?\n/).filter(line => line.startsWith('| ') && !HEADER.includes(line));
  return [...HEADER, row, ...previousRows].slice(0, HEADER.length + MAX_HISTORY_ROWS).join('\n');
}
