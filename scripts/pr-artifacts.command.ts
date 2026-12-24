#!/usr/bin/env node
/**
 * Builds the pull request artifacts for a Playwright run.
 *
 *   npm run pr-artifacts -- <report dir> <output dir> [<run dir>]
 *
 * Writes to <output dir>:
 * - failures.md, with the screenshots it shows copied alongside and listed in attachments.txt
 * - gallery.html, the failures on one self-contained page
 * - report.html, the Playwright report made to render in GitHub's artifact viewer (when there is a report)
 *
 * A missing report means the test job never got to write one; the artifacts then say why, from <run dir>: the run's
 * jobs in jobs.json and the failed jobs' logs in logs/<job id>.txt.
 *
 * Environment, all optional: HEAD_SHA (the tested commit), BASE_SHA (its base), RUN_URL (the workflow run),
 * REPORT_URL (the full HTML report on static hosting, linked for traces), VIEWER_REPORT_DIR (a smaller report for
 * report.html, e.g. the failures-only HTML report, used when the run has failures or flaky tests; otherwise, or when
 * it is missing, the full report).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  failureGalleryHtml,
  failuresMarkdown,
  findInfraProblems,
  type RunJob,
  readHtmlReport,
  sandboxSafeReport,
  summariseRun,
  viewerReportFor,
} from '../support/prArtifacts';

const [reportDir, outputDir, runDir] = process.argv.slice(2);
if (!reportDir || !outputDir) {
  console.error('Usage: npm run pr-artifacts -- <report dir> <output dir> [<run dir>]');
  process.exit(2);
}

const readIfExists = (file: string) => (existsSync(file) ? readFileSync(file) : undefined);

function readRunJobs(dir: string | undefined): { jobs: RunJob[]; logs: Record<string, string> } {
  const jobsJson = dir && readIfExists(path.join(dir, 'jobs.json'));
  const jobs: (RunJob & { id: number })[] = jobsJson ? JSON.parse(jobsJson.toString()) : [];
  const logs: Record<string, string> = {};
  for (const job of jobs) {
    const log = dir && readIfExists(path.join(dir, 'logs', `${job.id}.txt`));
    if (log) logs[job.name] = log.toString();
  }
  return { jobs, logs };
}

const reportHtml = readIfExists(path.join(reportDir, 'index.html'))?.toString();
const report = reportHtml ? readHtmlReport(reportDir) : undefined;
const { jobs, logs } = readRunJobs(runDir);
const summary = summariseRun(report, {
  commit: process.env.HEAD_SHA,
  base: process.env.BASE_SHA,
  runUrl: process.env.RUN_URL,
  reportUrl: process.env.REPORT_URL,
  infra: findInfraProblems(jobs, logs),
});

mkdirSync(outputDir, { recursive: true });
const output = (name: string) => path.join(outputDir, name);

const { markdown, screenshots } = failuresMarkdown(summary);
writeFileSync(output('failures.md'), markdown);
const attachments = screenshots.map(screenshot => {
  copyFileSync(path.join(reportDir, screenshot), output(path.basename(screenshot)));
  return output(path.basename(screenshot));
});
writeFileSync(output('attachments.txt'), attachments.map(file => `${file}\n`).join(''));

writeFileSync(
  output('gallery.html'),
  failureGalleryHtml(summary, screenshot => readIfExists(path.join(reportDir, screenshot))),
);
// The failures-only report when there are failures or flaky tests; when everything passed it would be empty, so the
// full report (see viewerReportFor)
const viewerDir = viewerReportFor(summary) === 'failures-only' ? process.env.VIEWER_REPORT_DIR : undefined;
const viewerHtml = (viewerDir && readIfExists(path.join(viewerDir, 'index.html'))?.toString()) || reportHtml;
console.log(`Playwright report artifact: the ${viewerDir ? 'failures-only' : 'full'} report`);
if (viewerHtml) writeFileSync(output('report.html'), sandboxSafeReport(viewerHtml, summary.reportUrl));

for (const warning of summary.warnings) console.log(warning);
console.log(`${summary.title}; wrote the artifacts to ${outputDir}`);
