import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildPayload, buildSummary, buildTitle, formatDuration } from './slack-test-summary.mjs';

describe('slack-test-summary', () => {
  it('titles a run by its result', () => {
    expect(buildTitle('Nightly', 'success')).toBe('✅ *Nightly passed*');
    expect(buildTitle('Nightly', 'failure')).toBe('❌ *Nightly failed*');
    expect(buildTitle('Nightly', 'cancelled')).toBe('⚠️ *Nightly: cancelled*');
  });

  it('formats durations', () => {
    expect(formatDuration(125_400)).toBe('2m 5s');
    expect(formatDuration(-5)).toBe('0m 0s');
  });

  it('sums CTRF summaries, counting flaky tests when the summary does not', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ctrf-'));
    try {
      const a = path.join(dir, 'a.json');
      const b = path.join(dir, 'b.json');
      writeFileSync(
        a,
        JSON.stringify({
          results: {
            summary: { tests: 3, passed: 2, failed: 1, skipped: 0, start: 0, stop: 60_000 },
            tests: [{ flaky: true }],
          },
        }),
      );
      writeFileSync(
        b,
        JSON.stringify({
          results: { summary: { tests: 1, passed: 1, failed: 0, skipped: 0, flaky: 0, start: 0, stop: 5_000 } },
        }),
      );
      expect(buildSummary([a, b])).toBe(
        '*Test results:*  ✅ 3 passed  ·  ❌ 1 failed  ·  ⏭️ 0 skipped  ·  ⚡ 1 flaky  ·  🧪 4 tests  ·  ⏱ 1m 5s',
      );
      expect(buildSummary([path.join(dir, 'missing.json')])).toBe('_Test summary unavailable._');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('links the run and the report when given', () => {
    const payload = buildPayload({
      RUN_NAME: 'CI',
      RESULT: 'success',
      RUN_URL: 'https://run',
      REPORT_URL: 'https://report',
      RESULTS_PATH: 'none.json',
    });
    expect(payload.text).toBe('✅ *CI passed*');
    expect(payload.blocks.at(-1)).toEqual({
      type: 'section',
      text: { type: 'mrkdwn', text: '<https://run|View run> | <https://report|View report>' },
    });
    expect(buildPayload({}).blocks).toHaveLength(2);
  });
});
