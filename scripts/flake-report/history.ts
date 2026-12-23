import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ScopeReport, Totals } from './aggregate';
import type { Scope } from './sources';

export interface WeekReport {
  /** The Monday the week starts on, YYYY-MM-DD */
  week: string;
  from: string;
  to: string;
  generatedAt: string;
  scopes: Record<Scope, ScopeReport>;
}

const totalsColumns: (keyof Totals)[] = [
  'runs',
  'runsWithFlake',
  'flakeEvents',
  'rerunFlakeEvents',
  'runsWithHardFailure',
  'failedRuns',
  'rescuedRuns',
  'failedOutsideTests',
  'dependabotRuns',
  'unreadable',
];

/**
 * Earlier weekly reports, from a checkout of the flake-history branch when a directory is given. Each week is kept
 * as weeks/<monday>.json, and summary.csv has one row per week and scope.
 */
export class History {
  private weeks = new Map<string, WeekReport>();

  constructor(private dir?: string) {
    const weeksDir = dir && join(dir, 'weeks');
    if (!weeksDir || !existsSync(weeksDir)) return;
    for (const file of readdirSync(weeksDir).filter(name => name.endsWith('.json'))) {
      const report: WeekReport = JSON.parse(readFileSync(join(weeksDir, file), 'utf8'));
      this.weeks.set(report.week, report);
    }
  }

  /** Keys of tests that flaked in any week before this one, or null if there is no earlier week */
  earlierFlakes(week: string, scope: Scope): Set<string> | null {
    const earlier = [...this.weeks.values()].filter(report => report.week < week);
    if (!earlier.length) return null;
    return new Set(earlier.flatMap(report => report.scopes[scope].tests.map(test => test.key)));
  }

  /** Up to `count` weeks ending with this one, oldest first */
  trend(week: string, scope: Scope, count = 6): { week: string; totals: Totals }[] {
    return [...this.weeks.values()]
      .filter(report => report.week <= week)
      .sort((a, b) => a.week.localeCompare(b.week))
      .slice(-count)
      .map(report => ({ week: report.week, totals: report.scopes[scope].totals }));
  }

  add(report: WeekReport) {
    this.weeks.set(report.week, report);
    if (!this.dir) return;
    mkdirSync(join(this.dir, 'weeks'), { recursive: true });
    writeFileSync(join(this.dir, 'weeks', `${report.week}.json`), `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(join(this.dir, 'summary.csv'), this.summaryCsv());
  }

  private summaryCsv() {
    const lines = [['week', 'scope', ...totalsColumns].join(',')];
    for (const report of [...this.weeks.values()].sort((a, b) => a.week.localeCompare(b.week))) {
      for (const [scope, { totals }] of Object.entries(report.scopes)) {
        lines.push([report.week, scope, ...totalsColumns.map(column => totals[column])].join(','));
      }
    }
    return `${lines.join('\n')}\n`;
  }
}
