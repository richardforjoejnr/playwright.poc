import { existsSync } from 'node:fs';
import path from 'node:path';

export const DEFAULT_REPEAT_EACH = 5;
export const MAX_REPEAT_EACH = 50;

/** What a flakiness run repeats. With no tags and no locations it repeats the whole suite. */
export type FlakySelection = { tags: string[]; locations: string[]; repeatEach: number };

export const FULL_SUITE: FlakySelection = { tags: [], locations: [], repeatEach: DEFAULT_REPEAT_EACH };

const TAG = /^@[A-Za-z0-9_-]+$/;
const LOCATION = /^(tests\/[A-Za-z0-9_./-]+\.spec\.ts)(?::\d+)?$/;
const REPEAT_EACH = /^repeat-each:\s*(\d+)$/;

/** The body of the first ```flaky fenced block in `text`, or undefined when there is none. */
export function extractFlakyBlock(text: string): string | undefined {
  return /^```flaky[ \t]*\r?\n([\s\S]*?)^```/m.exec(text)?.[1];
}

/** Whether an edit of a PR description added, removed or changed its ```flaky block. */
export function flakyBlockChanged(before: string, after: string): boolean {
  return extractFlakyBlock(before) !== extractFlakyBlock(after);
}

/**
 * Reads one entry per line: a `@tag`, a `tests/….spec.ts` path with an optional `:line`, or `repeat-each: N`.
 * Blank lines and lines starting with `#` are skipped. The text can come from a PR description, so anything else
 * is refused rather than passed to Playwright.
 */
export function parseFlakySelection(text: string, root = process.cwd()): FlakySelection {
  const selection: FlakySelection = { tags: [], locations: [], repeatEach: DEFAULT_REPEAT_EACH };
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const problem = (reason: string) => new Error(`Line ${index + 1} of the flaky selection, "${line}": ${reason}`);

    const repeat = REPEAT_EACH.exec(line);
    if (repeat) {
      const repeatEach = Number(repeat[1]);
      if (repeatEach < 1 || repeatEach > MAX_REPEAT_EACH) throw problem(`repeat-each must be 1 to ${MAX_REPEAT_EACH}`);
      selection.repeatEach = repeatEach;
      return;
    }
    if (TAG.test(line)) {
      selection.tags.push(line);
      return;
    }
    const location = LOCATION.exec(line);
    if (location) {
      const file = location[1] ?? '';
      if (file.split('/').includes('..')) throw problem('the path must stay inside tests/');
      if (!existsSync(path.join(root, file))) throw problem('no such spec file');
      selection.locations.push(line);
      return;
    }
    throw problem('expected a @tag, a tests/….spec.ts path (optionally with :line) or repeat-each: N');
  });
  return selection;
}

/**
 * The selection from a manual run's inputs, else from the PR description's ```flaky block, else the whole suite.
 * `tests` is the manual run's space-separated tags and paths.
 */
export function chooseFlakySelection(
  { tests, repeatEach, prBody }: { tests?: string; repeatEach?: string; prBody?: string },
  root = process.cwd(),
): { selection: FlakySelection; source: string } {
  if (tests?.trim() || repeatEach?.trim()) {
    const lines = (tests ?? '').trim().split(/\s+/);
    if (repeatEach?.trim()) lines.push(`repeat-each: ${repeatEach.trim()}`);
    return { selection: parseFlakySelection(lines.join('\n'), root), source: 'the workflow inputs' };
  }
  const block = prBody ? extractFlakyBlock(prBody) : undefined;
  if (block !== undefined) {
    return { selection: parseFlakySelection(block, root), source: "the PR description's flaky block" };
  }
  return { selection: FULL_SUITE, source: 'no selection, so the whole suite' };
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Arguments for `playwright`, with retries off: a retried pass would hide the flakiness the run is looking for.
 * `grepInvert` (FLAKY_GREP_INVERT) leaves out tests that must never be repeated, e.g. `@destructive`.
 */
export function flakyPlaywrightArgs(
  { tags, locations, repeatEach }: FlakySelection,
  grepInvert = process.env.FLAKY_GREP_INVERT?.trim(),
): string[] {
  // The lookahead keeps @cart from also matching a longer tag such as @cart-v2.
  const grep = tags.map(tag => `${escapeRegExp(tag)}(?![\\w-])`).join('|');
  return [
    'test',
    ...locations,
    ...(grep ? ['--grep', grep] : []),
    ...(grepInvert ? ['--grep-invert', grepInvert] : []),
    `--repeat-each=${repeatEach}`,
    // A random order shows up a test that depends on what an earlier one left behind.
    '--shuffle',
    '--retries=0',
  ];
}

export type RepeatedTest = { file: string; title: string; passed: number; failed: number };

/** Groups CTRF results, one per run of a test, into a count of passes and failures for each test. */
export function countRuns(tests: { name: string; status: string; filePath?: string }[], root = process.cwd()) {
  const counts = new Map<string, RepeatedTest>();
  for (const test of tests) {
    if (test.status === 'skipped') continue;
    const file = test.filePath ? path.relative(root, test.filePath) : '';
    const key = `${file}\n${test.name}`;
    const count = counts.get(key) ?? { file, title: test.name, passed: 0, failed: 0 };
    if (test.status === 'passed') count.passed++;
    else count.failed++;
    counts.set(key, count);
  }
  return [...counts.values()].sort((a, b) => b.failed - a.failed || a.file.localeCompare(b.file));
}

/** The command as it can be pasted into a shell, to reproduce a run locally. */
export function displayCommand(args: string[]): string {
  const quote = (arg: string) => (/^[\w@./:=-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`);
  return ['npx', 'playwright', ...args].map(quote).join(' ');
}

/** Markdown for the job summary: what is repeated and how. */
export function selectionSummary(selection: FlakySelection, source: string, grepInvert?: string): string[] {
  const code = (values: string[]) => values.map(value => `\`${value}\``).join(' ');
  return [
    '## Flakiness check',
    '',
    `**Selection:** ${source}`,
    ...(selection.tags.length ? ['', `**Tags:** ${code(selection.tags)}`] : []),
    ...(selection.locations.length ? ['', `**Specs:** ${code(selection.locations)}`] : []),
    '',
    `**Each test runs:** ${selection.repeatEach} times, with retries off`,
    '',
    '```sh',
    displayCommand(flakyPlaywrightArgs(selection, grepInvert)),
    '```',
  ];
}

/**
 * Markdown for the job summary: how many tests passed every run, and the counts for those that didn't.
 * `exitCode` is Playwright's, which is non-zero for failures no test result shows, such as no test matching.
 */
export function resultsSummary(tests: RepeatedTest[], exitCode: number): string[] {
  if (!tests.length) {
    return ['', `**No tests ran.** Playwright exited with code ${exitCode}; check that the selection matches a test.`];
  }
  const failing = tests.filter(test => test.failed > 0);
  const lines = ['', `**${tests.length - failing.length} of ${tests.length} test(s) passed every run.**`];
  if (!failing.length && exitCode !== 0) {
    lines.push('', `**Playwright exited with code ${exitCode} although no test failed.** See the job log.`);
  }
  if (failing.length) {
    lines.push('', '| Test | Passed | Failed |', '| --- | ---: | ---: |');
    for (const test of failing) {
      lines.push(`| \`${test.file}\` › ${test.title.replaceAll('|', '\\|')} | ${test.passed} | ${test.failed} |`);
    }
  }
  return lines;
}
