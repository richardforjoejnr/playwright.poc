import { describe, expect, it } from 'vitest';

import { findInfraProblems, type ReportFailure, redact, summariseRun } from '.';
import { describeInfraProblem, type RunJob } from './infraProblems';

const failedAt = (step: string): RunJob => ({
  name: 'e2e',
  conclusion: 'failure',
  steps: [{ name: step, conclusion: 'failure' }],
});
const causeOf = (log: string) => findInfraProblems([failedAt('Install')], { e2e: log })[0]?.cause;

describe('infrastructure causes', () => {
  it('names each known cause from the log line that shows it', () => {
    expect(causeOf('x\ndependency failed to start: container db exited (1)')).toBe(
      'a service dependency failed to start: container db exited (1)',
    );
    expect(causeOf('Error: manifest for app:1.2 not found')).toBe('a pinned image does not exist in the registry');
    expect(causeOf('manifest unknown')).toBe('a pinned image does not exist in the registry');
    expect(causeOf('Error: Failed to download Chromium v1234')).toBe('installing the Playwright browsers failed');
    expect(causeOf('failed to install browsers')).toBe('installing the Playwright browsers failed');
    expect(causeOf('npm error code E404')).toBe('npm install was refused (E404)');
    expect(causeOf('npm ERR! code ERESOLVE')).toBe('npm install was refused (ERESOLVE)');
    expect(causeOf('write: No space left on device')).toBe('the runner ran out of disk space');
    expect(causeOf('The job has exceeded the maximum execution time of 60m')).toBe('the job hit its time limit');
    expect(causeOf('nothing recognisable')).toBeUndefined();
  });

  it('prefers the more specific cause when a log shows several', () => {
    expect(causeOf('No space left on device\ncontainer app-db is unhealthy')).toBe(
      'app-db was unhealthy, so the services under test could not start',
    );
  });

  it('ignores passing jobs, jobs without a failed step, and the test step under any casing', () => {
    expect(findInfraProblems([{ name: 'a', conclusion: 'failure' }])).toEqual([]);
    expect(findInfraProblems([failedAt('run playwright tests')])).toEqual([]);
    expect(findInfraProblems([failedAt('Run Playwright tests (retry)')])).toEqual([
      { job: 'e2e', step: 'Run Playwright tests (retry)' },
    ]);
    expect(findInfraProblems([{ ...failedAt('x'), conclusion: 'cancelled' }])).toEqual([]);
  });

  it('describes a problem with and without a cause', () => {
    expect(describeInfraProblem({ job: 'j', step: 's' })).toBe('j failed at "s".');
    expect(describeInfraProblem({ job: 'j', step: 's', cause: 'c' })).toBe('j failed at "s": c.');
  });
});

describe('redact, more cases', () => {
  it('drops Authorization values in headers, JSON and assignments', () => {
    expect(redact('authorization: Token abc123')).toBe('authorization: <redacted>');
    expect(redact('"Authorization":"Basic dXNlcg=="')).toBe('"Authorization":"<redacted>"');
    expect(redact('Authorization=xyz')).toBe('Authorization=<redacted>');
  });

  it('drops a bearer token on its own, and secret form fields', () => {
    expect(redact('sent Bearer abc.def')).toBe('sent Bearer <token>');
    expect(redact('body: user=a&password=hunter2&next=1')).toBe('body: user=a&password=<redacted>&next=1');
    expect(redact('client_secret=s3 otp=123456')).toBe('client_secret=<redacted> otp=<redacted>');
  });

  it('keeps file paths and plain words with slashes', () => {
    expect(redact('at tests/a.spec.ts:1 and/or 50/50')).toBe('at tests/a.spec.ts:1 and/or 50/50');
  });

  it('only strips credentials from URLs that have them', () => {
    expect(redact('https://user:pw@host/x and https://host/y')).toBe('https://<credentials>@host/x and https://host/y');
    expect(redact('mailto:someone@example.com')).toBe('mailto:someone@example.com');
  });
});

const failure = (overrides: Partial<ReportFailure> = {}): ReportFailure => ({
  file: 'a.spec.ts',
  line: 1,
  title: 't',
  error: 'Error: boom',
  attachments: [],
  ...overrides,
});
const stats = { total: 1, expected: 0, unexpected: 1, flaky: 0, skipped: 0 };

describe('summariseRun, more cases', () => {
  it('cuts long errors and lines, saying how much it left out', () => {
    const error = [`${'x'.repeat(301)}`, ...Array.from({ length: 12 }, (_, i) => `line ${i}`)].join('\n');
    const [test] = summariseRun({ stats, failures: [failure({ error })] }).failingTests;
    const lines = test?.error.split('\n') ?? [];
    expect(lines[0]).toBe(`${'x'.repeat(300)}…`);
    expect(lines).toHaveLength(13);
    expect(lines.at(-1)).toBe('… 1 more lines');
    const exact = Array.from({ length: 12 }, (_, i) => `l${i}`).join('\n');
    expect(summariseRun({ stats, failures: [failure({ error: exact })] }).failingTests[0]?.error).toBe(exact);
    expect(summariseRun({ stats, failures: [failure({ error: 'y'.repeat(300) })] }).failingTests[0]?.error).toBe(
      'y'.repeat(300),
    );
  });

  it('keeps 20 failing tests and counts the rest', () => {
    const failures = Array.from({ length: 23 }, (_, i) => failure({ line: i }));
    const summary = summariseRun({ stats, failures });
    expect(summary.failingTests).toHaveLength(20);
    expect(summary.moreFailingTests).toBe(3);
    expect(summariseRun({ stats, failures: failures.slice(0, 20) }).moreFailingTests).toBe(0);
  });

  it('uses only a screenshot with a path, defaulting its type to PNG', () => {
    const attachments = [
      { name: 'screenshot', body: 'inline' },
      { name: 'trace', path: 'trace.zip' },
      { name: 'screenshot', path: 'shot.png' },
    ];
    expect(summariseRun({ stats, failures: [failure({ attachments })] }).failingTests[0]?.screenshot).toEqual({
      path: 'shot.png',
      contentType: 'image/png',
    });
    expect(summariseRun({ stats, failures: [failure()] }).failingTests[0]?.screenshot).toBeUndefined();
  });

  it('shows only the known diagnostics, redacted, and drops ones left empty', () => {
    const attachments = [
      { name: 'browser-page-errors', body: '  TypeError at https://h/x?token=1  ' },
      { name: 'stdout', body: 'noise' },
      { name: 'my-browser-console-errors', body: 'not ours' },
      { name: 'failed-network-requests', body: 'GET https://ads/x -> net::ERR_BLOCKED_BY_CLIENT' },
      { name: 'browser-console-errors' },
    ];
    expect(summariseRun({ stats, failures: [failure({ attachments })] }).failingTests[0]?.diagnostics).toEqual([
      { name: 'browser-page-errors', text: 'TypeError at https://h/x?…' },
    ]);
  });

  it('warns that failures may come from the infrastructure when tests did run', () => {
    const summary = summariseRun({ stats, failures: [] }, { infra: [{ job: 'j', step: 's' }] });
    expect(summary.warnings).toEqual([
      'Infrastructure problem: j failed at "s".',
      "Failures may come from that, not from this PR's changes.",
    ]);
  });

  it('says the tests did not run when there is no report and no known cause', () => {
    expect(summariseRun(undefined).warnings).toEqual([
      'The test job wrote no report, so its tests did not run.',
      "No tests ran, so this says nothing about this PR's changes. Re-run the job.",
    ]);
    expect(summariseRun(undefined).allPassed).toBe(false);
  });

  it('is not all-passed when something failed outside the tests, and formats short runs in seconds', () => {
    const summary = summariseRun({ stats, failures: [], errors: ['setup broke'], duration: 4_400 });
    expect(summary.allPassed).toBe(false);
    expect(summary.setupErrors).toEqual(['setup broke']);
    expect(summary.duration).toBe('4s');
    expect(summariseRun({ stats, failures: [], duration: 60_000 }).duration).toBe('1m 0s');
  });
});
