import { describe, expect, it } from 'vitest';

import { browserErrorsMarkdown, normaliseErrorMessage } from './browserErrorsSummary';

describe('normaliseErrorMessage', () => {
  it('collapses ids, numbers and query strings so repeats dedupe', () => {
    expect(normaliseErrorMessage('  Item 42 (f7ca3267-b967-452a-b08c-34ccd5a73806) failed at /api?x=1 ')).toBe(
      'Item <n> (<uuid>) failed at /api?<query>',
    );
    expect(normaliseErrorMessage('Item 7 failed')).toBe(normaliseErrorMessage('Item 9 failed'));
  });
});

describe('browserErrorsMarkdown', () => {
  it('lists errors most frequent first with totals, escaping table characters', () => {
    const markdown = browserErrorsMarkdown([
      { count: 1, example: 'rare | error', tests: new Set(['A']) },
      { count: 3, example: 'common `error`', tests: new Set(['B', 'C']) },
    ]);
    expect(markdown).toBe(
      [
        '## 🐛 Browser page errors: 4 occurrence(s) across 2 distinct error(s)',
        '',
        '_Uncaught JS errors seen during tests. Diagnostic only — they do not fail the run._',
        '',
        '| Count | Error | Test(s) |',
        '| ---: | --- | --- |',
        "| 3 | `common 'error'` | B<br>C |",
        '| 1 | `rare \\| error` | A |',
        '',
      ].join('\n'),
    );
  });

  it('shows five tests and counts the rest', () => {
    const tests = new Set(['1', '2', '3', '4', '5', '6', '7']);
    expect(browserErrorsMarkdown([{ count: 7, example: 'e', tests }])).toContain(
      '| 7 | `e` | 1<br>2<br>3<br>4<br>5<br>…+2 more |',
    );
  });
});
