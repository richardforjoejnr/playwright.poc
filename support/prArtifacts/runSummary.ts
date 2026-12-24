import { describeInfraProblem, type InfraProblem } from './infraProblems';
import type { HtmlReport, ReportFailure } from './report';

/**
 * The run the report came from. All optional: the artifacts leave out what is missing. `reportUrl` is the report on
 * static hosting, where traces open; they can't in GitHub's viewer.
 */
export type RunContext = {
  commit?: string;
  base?: string;
  runUrl?: string;
  reportUrl?: string;
  infra?: InfraProblem[];
};

/** A failing test as the artifacts show it: its first failed run, redacted and cut to a readable length. */
export type FailingTest = {
  location: string;
  title: string;
  failedRuns: number;
  error: string;
  screenshot?: { path: string; contentType: string };
  diagnostics: { name: string; text: string }[];
};

export type RunSummary = {
  title: string;
  commit?: string;
  base?: string;
  duration?: string;
  runUrl?: string;
  /** The full HTML report on static hosting; only an https URL is kept */
  reportUrl?: string;
  warnings: string[];
  setupErrors: string[];
  allPassed: boolean;
  /** Tests that failed, then passed on a retry */
  flakyCount: number;
  failingTests: FailingTest[];
  /** Failing tests left out to keep the artifact readable */
  moreFailingTests: number;
};

const MAX_FAILING_TESTS = 20;
const MAX_ERROR_LINES = 12;
const MAX_DIAGNOSTIC_LINES = 30;
const MAX_LINE_LENGTH = 300;
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
/** Attachments the failure-diagnostics and logManager fixtures add; shown under each failing test. */
const DIAGNOSTICS = /^(failed-network-requests|browser-console-errors|browser-page-errors)$/;
/** Lines that say nothing about the failure: requests the page fixture blocks on purpose. */
const NOISE = /net::ERR_BLOCKED_BY_CLIENT|NS_ERROR_ABORT/;

// Field names whose values are secret: password, newPassword, client_secret, refresh_token, apiKey, otp, …
// Bounded, not \w*, so a long run of word characters cannot make the match quadratic.
const SECRET_KEY = String.raw`\w{0,30}(?:password|passwd|secret|token|api_?key|otp)\w{0,30}`;
const SECRET_REPLACEMENTS: [RegExp, string][] = [
  // "password":"…" in JSON, and \"password\":\"…\" in JSON inside a string
  [new RegExp(String.raw`(\\?"${SECRET_KEY}\\?"\s*:\s*\\?")(?:[^"\\]|\\(?!"))*(\\?")`, 'gi'), '$1<redacted>$2'],
  // password: '…' or password: "…" in an object literal
  [new RegExp(String.raw`(\b${SECRET_KEY}\s*:\s*)(['"])(?:(?!\2).)*\2`, 'gi'), '$1$2<redacted>$2'],
  // password=… in a form body or log line
  [new RegExp(String.raw`(\b${SECRET_KEY}=)[^\s&"']+`, 'gi'), '$1<redacted>'],
];

/**
 * Removes what must not reach a PR: colour codes, JWTs, credentials in headers and URLs, query
 * strings and fragments of any URL (absolute, ws(s):// or relative, since they can carry tokens),
 * and the values of secret fields such as "password" in JSON or object literals.
 */
export function redact(text: string): string {
  const redacted = text
    .replace(ANSI, '')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<jwt>')
    .replace(/(\bAuthorization["']?\s*[:=]\s*["']?)(?:(?:Basic|Bearer|Digest|Token)\s+)?[^\s"',}]+/gi, '$1<redacted>')
    .replace(/(Bearer\s+)\S+/gi, '$1<token>')
    .replace(/(\b[a-z][a-z\d+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1<credentials>@')
    .replace(/((?:\b[a-z][a-z\d+.-]*:\/\/|(?<![\w.])\/)[^\s?#"'<>]*)([?#])[^\s"'<>]*/gi, '$1$2…');
  return SECRET_REPLACEMENTS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), redacted);
}

/** What both artifacts show. `report` is undefined when the test job wrote none. */
export function summariseRun(report: HtmlReport | undefined, context: RunContext = {}): RunSummary {
  const { stats } = report ?? {};
  const infra = context.infra ?? [];
  const warnings = infra.map(problem => `Infrastructure problem: ${describeInfraProblem(problem)}`);
  if (!report && !infra.length) warnings.push('The test job wrote no report, so its tests did not run.');
  if (warnings.length) {
    warnings.push(
      report
        ? "Failures may come from that, not from this PR's changes."
        : "No tests ran, so this says nothing about this PR's changes. Re-run the job.",
    );
  }

  const failingTests = report ? groupByTest(report.failures) : [];
  const setupErrors = (report?.errors ?? []).map(error => shorten(redact(error), MAX_ERROR_LINES));
  return {
    title: stats
      ? `Playwright: ${stats.expected} passed, ${stats.unexpected} failed, ${stats.flaky} flaky, ${stats.skipped} skipped`
      : 'Playwright: no results',
    commit: context.commit?.slice(0, 8),
    base: context.base?.slice(0, 8),
    duration: report?.duration ? formatDuration(report.duration) : undefined,
    runUrl: context.runUrl,
    ...(context.reportUrl?.startsWith('https://') && { reportUrl: context.reportUrl }),
    warnings,
    setupErrors,
    allPassed: Boolean(report) && !failingTests.length && !setupErrors.length,
    flakyCount: stats?.flaky ?? 0,
    failingTests: failingTests.slice(0, MAX_FAILING_TESTS),
    moreFailingTests: Math.max(failingTests.length - MAX_FAILING_TESTS, 0),
  };
}

/** One entry per test, from its first failure, counting how many of its runs failed. */
function groupByTest(failures: ReportFailure[]): FailingTest[] {
  const byTest = new Map<string, FailingTest>();
  for (const failure of failures) {
    const key = `${failure.file}:${failure.line} ${failure.title}`;
    const seen = byTest.get(key);
    if (seen) seen.failedRuns++;
    else byTest.set(key, toFailingTest(failure));
  }
  return [...byTest.values()];
}

function toFailingTest(failure: ReportFailure): FailingTest {
  const screenshot = failure.attachments.find(attachment => attachment.name === 'screenshot' && attachment.path);
  return {
    location: `${failure.file}:${failure.line}`,
    title: failure.title,
    failedRuns: 1,
    error: shorten(redact(failure.error), MAX_ERROR_LINES),
    screenshot: screenshot?.path
      ? { path: screenshot.path, contentType: screenshot.contentType ?? 'image/png' }
      : undefined,
    diagnostics: failure.attachments.flatMap(({ name, body }) => {
      if (!DIAGNOSTICS.test(name) || !body) return [];
      const text = redact(
        body
          .split('\n')
          .filter(line => !NOISE.test(line))
          .join('\n'),
      ).trim();
      return text ? [{ name, text: shorten(text, MAX_DIAGNOSTIC_LINES) }] : [];
    }),
  };
}

function shorten(text: string, maxLines: number): string {
  const lines = text
    .split('\n')
    .map(line => (line.length > MAX_LINE_LENGTH ? `${line.slice(0, MAX_LINE_LENGTH)}…` : line));
  const kept =
    lines.length > maxLines ? [...lines.slice(0, maxLines), `… ${lines.length - maxLines} more lines`] : lines;
  return kept.join('\n');
}

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return minutes ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

/**
 * Which HTML report the "Playwright report" artifact shows. The failures-only report (`onlyFailures`) when there is
 * something to look at, since it is far smaller; when everything passed it would be empty ("No tests found"), so the
 * full report, which is small then too: passing tests carry no screenshots, traces or videos.
 */
export function viewerReportFor(
  summary: Pick<RunSummary, 'failingTests' | 'moreFailingTests' | 'setupErrors' | 'flakyCount'>,
): 'failures-only' | 'full' {
  const somethingToShow =
    summary.failingTests.length > 0 ||
    summary.moreFailingTests > 0 ||
    summary.setupErrors.length > 0 ||
    summary.flakyCount > 0;
  return somethingToShow ? 'failures-only' : 'full';
}
