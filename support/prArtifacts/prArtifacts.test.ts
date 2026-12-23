import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, it } from 'vitest';

import {
  failureGalleryHtml,
  failuresMarkdown,
  findInfraProblems,
  type ReportFailure,
  readHtmlReport,
  redact,
  sandboxSafeReport,
  summariseRun,
} from '.';

const failure = (overrides: Partial<ReportFailure> = {}): ReportFailure => ({
  file: 'Login/Login.spec.ts',
  line: 12,
  title: 'Login › signs in',
  error: 'Error: expect(locator).toBeDisabled() failed',
  attachments: [],
  ...overrides,
});

const stats = { total: 3, expected: 1, unexpected: 2, flaky: 0, skipped: 0 };
const allPassed = { stats: { ...stats, expected: 3, unexpected: 0 }, failures: [] };
const dbUnhealthy = {
  job: 'Run Playwright tests',
  step: 'Start services',
  cause: 'db was unhealthy',
};

describe('redact', () => {
  it('drops query strings, JWTs, bearer tokens and colour codes', () => {
    const text =
      '\u001b[2mGET https://host/reset?token=abc -> 500\u001b[22m Bearer secret eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';
    assert.equal(redact(text), 'GET https://host/reset?… -> 500 Bearer <token> <jwt>');
  });

  it('drops URL fragments, which can carry an SSO access token', () => {
    assert.equal(
      redact('navigated to http://localhost:3000/sso/callback#access_token=abc&state=xyz'),
      'navigated to http://localhost:3000/sso/callback#…',
    );
  });

  it('drops the query string of socket and relative URLs', () => {
    assert.equal(
      redact('wss://host:3001/socket.io/?EIO=4&token=abc failed; GET /api/reset?token=abc -> 404'),
      'wss://host:3001/socket.io/?… failed; GET /api/reset?… -> 404',
    );
  });

  it('drops credentials in a URL and in an Authorization header', () => {
    assert.equal(
      redact('postgres://app_user:s3cret@db:5432/app Authorization: Basic dXNlcjpwYXNz'),
      'postgres://<credentials>@db:5432/app Authorization: <redacted>',
    );
  });

  it('drops secret fields in JSON, escaped JSON and object literals', () => {
    assert.equal(
      redact(`{"email":"a@b.c","password":"hunter2"} "{\\"refresh_token\\":\\"r1\\"}" { apiKey: 'k1' }`),
      `{"email":"a@b.c","password":"<redacted>"} "{\\"refresh_token\\":\\"<redacted>\\"}" { apiKey: '<redacted>' }`,
    );
  });

  it('keeps ordinary error text readable', () => {
    const text =
      "Error: expect(locator).toHaveText(expected) failed at tests/Login/Login.spec.ts:33:3 (issue #42) getByRole('button', { name: 'Sign in' })";
    assert.equal(redact(text), text);
  });
});

describe('findInfraProblems', () => {
  const infraJob = {
    name: 'Run Playwright Tests / Run Playwright tests',
    conclusion: 'failure',
    steps: [
      { name: 'Install npm dependencies', conclusion: 'success' },
      { name: 'Start services', conclusion: 'failure' },
      { name: 'Run Playwright tests', conclusion: 'skipped' },
    ],
  };

  it('names the step a job failed at before its tests ran, and the cause in its log', () => {
    const log = [
      '12:48:19Z  Container app-db Error dependency app-db failed to start',
      '12:48:19Z dependency failed to start: container app-db is unhealthy',
    ].join('\n');
    assert.deepEqual(findInfraProblems([infraJob], { [infraJob.name]: log }), [
      {
        job: infraJob.name,
        step: 'Start services',
        cause: 'app-db was unhealthy, so the services under test could not start',
      },
    ]);
  });

  it('names a registry login that timed out', () => {
    const job = { ...infraJob, steps: [{ name: 'Log in to the registry', conclusion: 'failure' }] };
    const log = 'Error response from daemon: Get "https://registry.example.com/v2/": context deadline exceeded';
    assert.deepEqual(findInfraProblems([job], { [job.name]: log }), [
      {
        job: job.name,
        step: 'Log in to the registry',
        cause: 'logging in to the registry.example.com registry timed out',
      },
    ]);
  });

  it('reports only jobs that failed outside the step running the tests', () => {
    const testsFailed = {
      ...infraJob,
      name: 'tests',
      steps: [{ name: 'Run Playwright tests', conclusion: 'failure' }],
    };
    const passed = { ...infraJob, name: 'passed', conclusion: 'success' };
    assert.deepEqual(findInfraProblems([testsFailed, passed, infraJob]), [
      { job: infraJob.name, step: 'Start services' },
    ]);
  });
});

describe('summariseRun', () => {
  it('lists a test once with its failed runs, screenshot and diagnostics, without the health-check noise', () => {
    const attachments = [
      { name: 'screenshot', contentType: 'image/png', path: 'data/abc.png' },
      {
        name: 'failed-network-requests',
        body: '19:10:47 GET https://events.example.com/collect -> net::ERR_BLOCKED_BY_CLIENT\n19:10:48 PATCH http://localhost:3001/items/1?x=1 -> 500',
      },
      { name: 'browser-console-errors', body: 'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT' },
    ];
    const summary = summariseRun({ stats, failures: [failure({ attachments }), failure()] });
    assert.deepEqual(summary.failingTests, [
      {
        location: 'Login/Login.spec.ts:12',
        title: 'Login › signs in',
        failedRuns: 2,
        error: 'Error: expect(locator).toBeDisabled() failed',
        screenshot: { path: 'data/abc.png', contentType: 'image/png' },
        diagnostics: [
          { name: 'failed-network-requests', text: '19:10:48 PATCH http://localhost:3001/items/1?… -> 500' },
        ],
      },
    ]);
  });

  it('warns that the PR may not be at fault when the run hit an infrastructure problem', () => {
    assert.deepEqual(summariseRun(undefined, { infra: [dbUnhealthy] }).warnings, [
      'Infrastructure problem: Run Playwright tests failed at "Start services": db was unhealthy.',
      "No tests ran, so this says nothing about this PR's changes. Re-run the job.",
    ]);
  });
});

describe('summariseRun report URL', () => {
  it('keeps only an https report URL, so a link can never run script', () => {
    assert.equal(summariseRun(allPassed, { reportUrl: 'javascript:alert(1)' }).reportUrl, undefined);
    assert.equal(summariseRun(allPassed, { reportUrl: 'https://reports/a' }).reportUrl, 'https://reports/a');
  });
});

describe('failuresMarkdown', () => {
  it('links the hosted report for traces when a test failed', () => {
    const { markdown } = failuresMarkdown(
      summariseRun({ stats, failures: [failure()] }, { reportUrl: 'https://reports/abc/index.html' }),
    );
    assert.match(
      markdown,
      /Traces: Site available \[here\]\(https:\/\/reports\/abc\/index.html\) \(right-click it and choose \*\*Open link in new tab\*\*/,
    );
  });

  it('gives the counts, commit, base, run time and run link, and says every test passed', () => {
    const { markdown, screenshots } = failuresMarkdown(
      summariseRun(
        { ...allPassed, duration: 1_112_000 },
        { commit: '0123456789', base: 'abcdef0123', runUrl: 'https://run' },
      ),
    );
    assert.equal(
      markdown,
      '## Playwright: 3 passed, 0 failed, 0 flaky, 0 skipped\n\nCommit `01234567` on base `abcdef01` · ran 18m 32s · [workflow run](https://run)\n\nEvery test passed.\n',
    );
    assert.deepEqual(screenshots, []);
  });

  it('says why no tests ran when the test job wrote no report', () => {
    const { markdown } = failuresMarkdown(summariseRun(undefined, { commit: '0123456789', infra: [dbUnhealthy] }));
    assert.equal(
      markdown,
      [
        '## Playwright: no results',
        '',
        'Commit `01234567`',
        '',
        '> ⚠️ Infrastructure problem: Run Playwright tests failed at "Start services": db was unhealthy.',
        '>',
        "> No tests ran, so this says nothing about this PR's changes. Re-run the job.",
        '',
      ].join('\n'),
    );
  });

  it('shows a failing test with its screenshot by file name, and errors from outside any test', () => {
    const attachments = [{ name: 'screenshot', contentType: 'image/png', path: 'data/abc.png' }];
    const { markdown, screenshots } = failuresMarkdown(
      summariseRun({ stats, failures: [failure({ attachments })], errors: ['globalSetup: the API is down'] }),
    );
    assert.match(markdown, /Failed outside any test:\n\n```text\nglobalSetup: the API is down\n```/);
    assert.match(markdown, /### ❌ `Login\/Login\.spec\.ts:12` › Login › signs in\n/);
    assert.match(markdown, /!\[Screenshot when it failed\]\(abc\.png\)/);
    assert.deepEqual(screenshots, ['data/abc.png']);
  });
});

describe('failureGalleryHtml', () => {
  it('links the hosted report for traces when a test failed', () => {
    const html = failureGalleryHtml(
      summariseRun({ stats, failures: [failure()] }, { reportUrl: 'https://reports/abc/index.html' }),
      () => undefined,
    );
    assert.match(html, /Traces: Site available <a href="https:\/\/reports\/abc\/index.html" target="_blank"/);
    assert.match(html, /or copy <code>https:\/\/reports\/abc\/index.html<\/code>/);
  });

  it('shows each failing test with its error escaped, its screenshot inline and its diagnostics', () => {
    const attachments = [
      { name: 'screenshot', contentType: 'image/png', path: 'data/abc.png' },
      { name: 'browser-page-errors', body: 'TypeError <undefined>' },
    ];
    const html = failureGalleryHtml(
      summariseRun(
        { stats, failures: [failure({ attachments, error: 'Expected <b>' })] },
        { commit: '0123456789', runUrl: 'https://run' },
      ),
      reportPath => (reportPath === 'data/abc.png' ? Buffer.from('png-bytes') : undefined),
    );
    assert.match(html, /<h1>Playwright: 1 passed, 2 failed, 0 flaky, 0 skipped<\/h1>/);
    assert.match(html, /Commit <code>01234567<\/code> · <a href="https:\/\/run"[^>]*>workflow run<\/a>/);
    assert.match(html, /<pre>Expected &lt;b&gt;<\/pre>/);
    assert.match(html, new RegExp(`src="data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}"`));
    assert.match(html, /<summary>browser-page-errors<\/summary><pre>TypeError &lt;undefined&gt;<\/pre>/);
  });

  it('shows the infrastructure warning', () => {
    const html = failureGalleryHtml(summariseRun(undefined, { infra: [dbUnhealthy] }), () => undefined);
    assert.match(
      html,
      /<p class="warning">⚠️ Infrastructure problem: Run Playwright tests failed at &quot;Start services&quot;/,
    );
  });
});

describe('readHtmlReport', () => {
  it('reads the failed runs from the zip embedded in index.html', () => {
    const zip = new AdmZip();
    zip.addFile(
      'report.json',
      Buffer.from(JSON.stringify({ stats, duration: 61_000, errors: [{ message: 'globalSetup: the API is down' }] })),
    );
    const results = (status: string) => [{ status, errors: [{ message: 'boom' }], attachments: [] }];
    zip.addFile(
      'a.json',
      Buffer.from(
        JSON.stringify({
          tests: [
            {
              title: 'fails',
              path: ['Suite'],
              location: { file: 'A.spec.ts', line: 3 },
              outcome: 'unexpected',
              results: results('failed'),
            },
            {
              title: 'passes',
              path: ['Suite'],
              location: { file: 'A.spec.ts', line: 9 },
              outcome: 'expected',
              results: results('passed'),
            },
          ],
        }),
      ),
    );
    const dir = mkdtempSync(path.join(tmpdir(), 'pr-artifacts-test-'));
    writeFileSync(
      path.join(dir, 'index.html'),
      `<html><template id="playwrightReportBase64">data:application/zip;base64,${zip.toBuffer().toString('base64')}</template></html>`,
    );

    assert.deepEqual(readHtmlReport(dir), {
      stats,
      failures: [{ file: 'A.spec.ts', line: 3, title: 'Suite › fails', error: 'boom', attachments: [] }],
      duration: 61_000,
      errors: ['globalSetup: the API is down'],
    });
  });
});

describe('sandboxSafeReport', () => {
  it('adds the storage fallback first in <head>, before the report scripts', () => {
    const html = sandboxSafeReport(
      '<html><head><meta charset="utf-8"><script type="module">app()</script></head></html>',
    );
    assert.ok(html.indexOf("'localStorage', 'sessionStorage'") < html.indexOf('app()'));
    assert.match(html, /^<html><head><script>/);
  });

  it('links the hosted report for traces at the top of <body>', () => {
    const html = sandboxSafeReport(
      '<html><head></head><body><div id="root"></div></body></html>',
      'https://reports/abc/index.html',
    );
    assert.match(
      html,
      /<body><p [^>]*>Traces don't open here\. Site available <a href="https:\/\/reports\/abc\/index.html"/,
    );
    assert.match(html, /<\/p><div id="root">/);
  });

  it('refuses HTML without a <head>', () => {
    assert.throws(() => sandboxSafeReport('<html><body></body></html>'), /no <head>/);
  });
});
