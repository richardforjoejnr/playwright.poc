import path from 'node:path';

import type { RunSummary } from './runSummary';

const fence = (text: string) => ['```text', text.replaceAll('```', "'''"), '```'];

/**
 * The "Playwright failures" artifact. Its screenshots are attached alongside it, so they are referenced by file name:
 * `screenshots` lists their report paths, to copy next to the Markdown.
 */
export function failuresMarkdown(summary: RunSummary): { markdown: string; screenshots: string[] } {
  const details = [
    summary.commit && `Commit \`${summary.commit}\`${summary.base ? ` on base \`${summary.base}\`` : ''}`,
    summary.duration && `ran ${summary.duration}`,
    summary.runUrl && `[workflow run](${summary.runUrl})`,
  ].filter(Boolean);
  const lines = [`## ${summary.title}`, '', details.join(' · ')];
  if (summary.reportUrl && summary.failingTests.length) {
    lines.push(
      '',
      `Traces: Site available [here](${summary.reportUrl}) (right-click it and choose **Open link in new tab** to keep this page). Open a failing test there and click **View trace**.`,
    );
  }

  if (summary.warnings.length) {
    lines.push(
      '',
      ...summary.warnings.flatMap((warning, index) => (index ? ['>', `> ${warning}`] : [`> ⚠️ ${warning}`])),
    );
  }
  for (const error of summary.setupErrors) lines.push('', 'Failed outside any test:', '', ...fence(error));
  if (summary.allPassed) lines.push('', 'Every test passed.');

  const screenshots: string[] = [];
  for (const test of summary.failingTests) {
    lines.push('', `### ❌ \`${test.location}\` › ${test.title}`);
    if (test.failedRuns > 1) lines.push('', `Failed in ${test.failedRuns} runs; the first is shown.`);
    lines.push('', ...fence(test.error));
    if (test.screenshot) {
      screenshots.push(test.screenshot.path);
      lines.push('', `![Screenshot when it failed](${path.basename(test.screenshot.path)})`);
    }
    for (const { name, text } of test.diagnostics) {
      lines.push('', `<details><summary>${name}</summary>`, '', ...fence(text), '', '</details>');
    }
  }
  if (summary.moreFailingTests) {
    lines.push('', `… and ${summary.moreFailingTests} more failing tests. See the workflow run for all of them.`);
  }
  return { markdown: `${lines.join('\n')}\n`, screenshots };
}
