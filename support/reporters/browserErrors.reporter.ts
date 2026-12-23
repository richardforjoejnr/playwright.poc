import fs from 'node:fs';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

import { PAGE_ERRORS_ATTACHMENT } from '../fixtures/logManager';
import { type BrowserErrorEntry, browserErrorsMarkdown, normaliseErrorMessage } from './browserErrorsSummary';

/**
 * Collates the uncaught page errors the logManager fixture attaches, across the whole run, deduped by a normalised
 * signature, and writes a Markdown summary (default `browser-errors.md`). In GitHub Actions it is also appended to
 * the job summary. Diagnostic only: it never fails a run.
 */
export default class BrowserErrorsReporter implements Reporter {
  private readonly errors = new Map<string, BrowserErrorEntry>();
  private readonly outputFile: string;

  constructor(options: { outputFile?: string } = {}) {
    this.outputFile = options.outputFile ?? 'browser-errors.md';
  }

  printsToStdio(): boolean {
    return false;
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const attachment = result.attachments.find(a => a.name === PAGE_ERRORS_ATTACHMENT);
    if (!attachment) return;
    const body = attachment.body
      ? attachment.body.toString('utf8')
      : attachment.path && fs.existsSync(attachment.path)
        ? fs.readFileSync(attachment.path, 'utf8')
        : '';
    const title = test.titlePath().filter(Boolean).join(' › ');
    for (const block of body.split('\n\n')) {
      const message = block.split('\n')[0]?.trim();
      if (!message) continue;
      const signature = normaliseErrorMessage(message);
      const entry = this.errors.get(signature) ?? { count: 0, example: message, tests: new Set<string>() };
      entry.count += 1;
      entry.tests.add(title);
      this.errors.set(signature, entry);
    }
  }

  onEnd(): void {
    try {
      fs.rmSync(this.outputFile, { force: true });
      if (!this.errors.size) return;
      const markdown = browserErrorsMarkdown([...this.errors.values()]);
      fs.writeFileSync(this.outputFile, markdown);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
      console.log(`\n${markdown}`);
    } catch {
      // Best effort: reporting never fails a run.
    }
  }
}
