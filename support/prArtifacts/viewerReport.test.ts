import { describe, expect, it } from 'vitest';

import { type ReportFailure, summariseRun, viewerReportFor } from '.';

const failure: ReportFailure = {
  file: 'Login/Login.spec.ts',
  line: 12,
  title: 'Signing in › refused',
  error: 'Error: x',
  attachments: [],
};
const stats = (overrides: Partial<{ expected: number; unexpected: number; flaky: number; skipped: number }> = {}) => ({
  total: 30,
  expected: 30,
  unexpected: 0,
  flaky: 0,
  skipped: 0,
  ...overrides,
});

describe('the Playwright report artifact', () => {
  it('shows the full report when every test passed, since a failures-only one would be empty', () => {
    const summary = summariseRun({ stats: stats(), failures: [] });
    expect(summary.flakyCount).toBe(0);
    expect(viewerReportFor(summary)).toBe('full');
  });

  it('shows the failures-only report when a test failed', () => {
    expect(viewerReportFor(summariseRun({ stats: stats({ expected: 29, unexpected: 1 }), failures: [failure] }))).toBe(
      'failures-only',
    );
  });

  it('shows the failures-only report when a test was flaky, even with nothing failing', () => {
    const summary = summariseRun({ stats: stats({ expected: 29, flaky: 1 }), failures: [] });
    expect(summary.flakyCount).toBe(1);
    expect(viewerReportFor(summary)).toBe('failures-only');
  });

  it('shows the failures-only report for errors outside any test, and when failures overflow the list', () => {
    const base = { failingTests: [], moreFailingTests: 0, setupErrors: [], flakyCount: 0 };
    expect(viewerReportFor({ ...base, setupErrors: ['Error: global setup failed'] })).toBe('failures-only');
    expect(viewerReportFor({ ...base, moreFailingTests: 3 })).toBe('failures-only');
    expect(viewerReportFor(base)).toBe('full');
  });

  it('counts no flaky tests when there is no report', () => {
    expect(summariseRun(undefined).flakyCount).toBe(0);
  });
});
