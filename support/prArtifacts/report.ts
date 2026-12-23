import { readFileSync } from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';

export type ReportAttachment = { name: string; contentType?: string; path?: string; body?: string };

export type ReportFailure = {
  file: string;
  line: number;
  title: string;
  error: string;
  attachments: ReportAttachment[];
};

export type ReportStats = { total: number; expected: number; unexpected: number; flaky: number; skipped: number };

/** `errors` are failures outside any test, such as global setup. `duration` is in ms. */
export type HtmlReport = { stats: ReportStats; failures: ReportFailure[]; duration?: number; errors?: string[] };

type ReportTest = {
  title: string;
  path?: string[];
  location: { file: string; line: number };
  outcome: string;
  results: { status: string; errors?: { message?: string }[]; attachments: ReportAttachment[] }[];
};

const EMBEDDED_REPORT = /<template id="playwrightReportBase64">data:application\/zip;base64,([^<]+)<\/template>/;

/** Reads the results Playwright's HTML reporter embeds in index.html as a zip of JSON files. */
export function readHtmlReport(reportDir: string): HtmlReport {
  const match = EMBEDDED_REPORT.exec(readFileSync(path.join(reportDir, 'index.html'), 'utf8'));
  if (!match) throw new Error(`${reportDir}/index.html has no embedded report data`);

  const zip = new AdmZip(Buffer.from(match[1] ?? '', 'base64'));
  const entries = new Map(zip.getEntries().map(entry => [entry.entryName, entry]));
  const readJson = (name: string) => JSON.parse(entries.get(name)?.getData().toString('utf8') ?? 'null');
  const report = readJson('report.json');
  if (!report) throw new Error(`${reportDir}/index.html has no report.json in its embedded data`);
  const testFiles = [...entries.keys()].filter(name => name.endsWith('.json') && name !== 'report.json').sort();
  const failures = testFiles.flatMap(name => ((readJson(name)?.tests ?? []) as ReportTest[]).flatMap(failureOf));
  const errors: (string | { message?: string })[] = report.errors ?? [];

  return {
    stats: report.stats,
    failures,
    duration: report.duration,
    errors: errors.map(error => (typeof error === 'string' ? error : (error.message ?? ''))).filter(Boolean),
  };
}

/** The test's first failed run, if the test failed. */
function failureOf(test: ReportTest): ReportFailure[] {
  if (test.outcome !== 'unexpected') return [];
  const failedRun = test.results.find(result => !['passed', 'skipped'].includes(result.status));
  if (!failedRun) return [];
  return [
    {
      file: test.location.file,
      line: test.location.line,
      title: [...(test.path ?? []), test.title].filter(Boolean).join(' › '),
      error: failedRun.errors?.[0]?.message ?? failedRun.status,
      attachments: failedRun.attachments,
    },
  ];
}
