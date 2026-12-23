import type { ScopeReport, TestRow, Totals } from './aggregate';
import type { WeekReport } from './history';
import { type Scope, scopeTitles } from './sources';

type Trend = { week: string; totals: Totals }[];

const percent = (count: number, total: number) => (total ? `${Math.round((100 * count) / total)}%` : 'n/a');

const flakeRate = (totals: Totals) => percent(totals.runsWithFlake, totals.runs);

export function shortDate(date: string) {
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const testLabel = (test: TestRow) => `${test.file} › ${test.name}`;

/** The change in the share of runs with a flaky test, in percentage points, against the week before */
function change(trend: Trend) {
  const [previous, current] = trend.slice(-2);
  if (!previous || !current?.totals.runs || !previous.totals.runs) return null;
  const points = Math.round(
    (100 * current.totals.runsWithFlake) / current.totals.runs -
      (100 * previous.totals.runsWithFlake) / previous.totals.runs,
  );
  if (points === 0) return `level with last week (${flakeRate(previous.totals)})`;
  return `${points > 0 ? 'up' : 'down'} ${Math.abs(points)} points from ${flakeRate(previous.totals)} last week`;
}

const trendLine = (trend: Trend) => trend.map(({ week, totals }) => `${shortDate(week)}: ${flakeRate(totals)}`);

const escapeCell = (text: string) => text.replaceAll('|', '\\|');

function totalsRow(label: string, totals: Totals) {
  return `| ${escapeCell(label)} | ${totals.runs} | ${flakeRate(totals)} | ${totals.flakeEvents} | ${percent(totals.runsWithHardFailure, totals.runs)} | ${totals.rescuedRuns} of ${totals.failedRuns} | ${totals.failedOutsideTests} | ${totals.unreadable} | ${totals.dependabotRuns} |`;
}

function scopeMarkdown(scope: Scope, report: ScopeReport, trend: Trend) {
  const { totals } = report;
  const lines = [
    `### ${scopeTitles[scope]}`,
    '',
    `**${flakeRate(totals)}** of runs had a flaky test (${totals.runsWithFlake} of ${totals.runs})${change(trend) ? `, ${change(trend)}` : ''}.`,
    `${totals.flakeEvents} flake events (${totals.runs ? Math.round((100 * totals.flakeEvents) / totals.runs) : 0} per 100 runs), ${totals.rerunFlakeEvents} of them from re-runs that turned a failure green.`,
    '',
    `Trend: ${trendLine(trend).join(' → ')}`,
    '',
    '| Source | Runs | With a flaky test | Flake events | With a hard failure | Failed runs a re-run turned green | Failed outside the tests | Results unreadable (not counted) | Dependabot (not counted) |',
    '| --- | --: | --: | --: | --: | --: | --: | --: | --: |',
    ...Object.entries(report.bySource).map(([label, sourceTotals]) => totalsRow(label, sourceTotals)),
    totalsRow('**All**', totals),
    '',
  ];

  if (report.tests.length) {
    lines.push(
      '#### Most flaky tests',
      '',
      '| Test | Flakes | Flaked in | From re-runs |',
      '| --- | --: | --: | --: |',
      ...report.tests
        .slice(0, 10)
        .map(
          test =>
            `| ${escapeCell(testLabel(test))} | ${test.flakes} | ${percent(test.flakes, test.runs)} of ${test.runs} runs | ${test.rerunFlakes} |`,
        ),
      '',
    );
  }

  lines.push('#### Flaked for the first time', '');
  if (report.firstTime === null) {
    lines.push('No earlier weeks to compare with.');
  } else if (!report.firstTime.length) {
    lines.push('None.');
  } else {
    const byKey = new Map(report.tests.map(test => [test.key, test]));
    lines.push(...report.firstTime.map(key => `- ${testLabel(byKey.get(key) as TestRow)}`));
  }
  lines.push('');

  const rescued = report.runs.filter(run => run.rescued && !run.dependabot);
  if (rescued.length) {
    lines.push(
      '#### Failures a re-run turned green',
      '',
      ...rescued.map(
        run => `- [${run.source} ${run.branch}, attempt ${run.attempt}](${run.url}): ${run.failed.length} failed tests`,
      ),
      '',
    );
  }
  return lines.join('\n');
}

export function markdown(report: WeekReport, trends: Record<Scope, Trend>) {
  return [
    `## Playwright flakes, week of ${shortDate(report.week)}`,
    '',
    `Runs created ${shortDate(report.from)} to ${shortDate(new Date(Date.parse(report.to) - 1).toISOString())} (UTC). A run is one attempt that finished and uploaded test results; cancelled attempts are not counted.`,
    '',
    ...(Object.keys(report.scopes) as Scope[]).map(scope => scopeMarkdown(scope, report.scopes[scope], trends[scope])),
  ].join('\n');
}

export function slackPayload(
  report: WeekReport,
  trends: Record<Scope, Trend>,
  channel: string | undefined,
  reportUrl?: string,
) {
  const { callers, suite } = report.scopes;
  const callersChange = change(trends.callers);
  const suiteChange = change(trends.suite);
  const lines = [
    `*Playwright flakes, week of ${shortDate(report.week)}*`,
    '',
    `*${scopeTitles.callers}:* ${flakeRate(callers.totals)} of runs had a flaky test (${callers.totals.runsWithFlake} of ${callers.totals.runs})${callersChange ? `, ${callersChange}` : ''}.`,
    `Trend: ${trendLine(trends.callers).join(' → ')}`,
    `Re-runs turned ${callers.totals.rescuedRuns} of ${callers.totals.failedRuns} failed runs green.`,
  ];
  if (callers.tests.length) {
    lines.push(
      'Most flaky tests:',
      ...callers.tests
        .slice(0, 5)
        .map(
          (test, index) =>
            `${index + 1}. ${testLabel(test)}: ${test.flakes} (${percent(test.flakes, test.runs)} of runs)`,
        ),
    );
  }
  lines.push(
    '',
    `*${scopeTitles.suite}:* ${flakeRate(suite.totals)} of runs had a flaky test (${suite.totals.runsWithFlake} of ${suite.totals.runs})${suiteChange ? `, ${suiteChange}` : ''}. Trend: ${trendLine(trends.suite).join(' → ')}`,
  );
  if (reportUrl) lines.push('', `<${reportUrl}|Full report>`);

  const text = lines.join('\n');
  return { ...(channel ? { channel } : {}), text, blocks: [{ type: 'section', text: { type: 'mrkdwn', text } }] };
}
