export type BrowserErrorEntry = { count: number; example: string; tests: Set<string> };

const MAX_TESTS_SHOWN = 5;

/** Collapses volatile parts (ids, numbers, URLs' query strings) so the same error dedupes across tests and runs. */
export function normaliseErrorMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/\?[^\s)]*/g, '?<query>')
    .replace(/\b\d+\b/g, '<n>')
    .trim();
}

const escapeCell = (text: string) => text.replaceAll('|', '\\|').replaceAll('`', "'");

/** A Markdown table of the run's distinct page errors, most frequent first. */
export function browserErrorsMarkdown(entries: BrowserErrorEntry[]): string {
  const rows = [...entries].sort((a, b) => b.count - a.count);
  const total = rows.reduce((sum, e) => sum + e.count, 0);
  const lines = [
    `## 🐛 Browser page errors: ${total} occurrence(s) across ${rows.length} distinct error(s)`,
    '',
    '_Uncaught JS errors seen during tests. Diagnostic only — they do not fail the run._',
    '',
    '| Count | Error | Test(s) |',
    '| ---: | --- | --- |',
    ...rows.map(entry => {
      const tests = [...entry.tests];
      const more = tests.length > MAX_TESTS_SHOWN ? `<br>…+${tests.length - MAX_TESTS_SHOWN} more` : '';
      const shown = tests.slice(0, MAX_TESTS_SHOWN).map(escapeCell).join('<br>');
      return `| ${entry.count} | \`${escapeCell(entry.example)}\` | ${shown}${more} |`;
    }),
  ];
  return `${lines.join('\n')}\n`;
}
