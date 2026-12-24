/**
 * The "Visual regression" PR artifacts: what each Visual Regression Tracker build found, as Markdown (the artifact's
 * body) and as one self-contained HTML gallery with the baseline, the new screenshot and the difference side by side.
 * Images are inlined as data URIs: GitHub's sandboxed artifact viewer loads nothing else, and a throwaway CI server
 * is gone by the time anyone looks.
 */
import { escapeHtml } from '../prArtifacts/escapeHtml';
import { redact } from '../prArtifacts/runSummary';
import { summarize, type VrtStatus, type VrtTestRun } from './vrtApi';

export interface VrtBuildResult {
  /** What the build was, e.g. its ciBuildId ("…-compare") or "Visual regression" */
  label: string;
  runs: VrtTestRun[];
  /** The build in the review UI, when it outlives the run (a hosted server) */
  url?: string | undefined;
}

export interface VrtArtifactContext {
  commit?: string | undefined;
  runUrl?: string | undefined;
}

const ICON: Record<VrtStatus, string> = {
  ok: '✅',
  approved: '✅',
  autoApproved: '✅',
  new: '🆕',
  unresolved: '❌',
  failed: '⛔',
};

/** The part of a ciBuildId that says what the build was: "gh-123-1-compare" -> "compare". */
export function stageOf(label: string): string {
  return /^gh-\d+-\d+-(.+)$/.exec(label)?.[1] ?? label;
}

const variant = (run: VrtTestRun) => [run.browser, run.viewport].filter(Boolean).join(', ');
const percent = (value: number | null | undefined) => (typeof value === 'number' ? `${value.toFixed(2)}%` : '');
const cell = (text: string) => redact(text).replace(/\|/g, '\\|');
const headline = (results: VrtBuildResult[]) => {
  const review = results.reduce((n, result) => n + summarize(result.runs).needsReview.length, 0);
  const total = results.reduce((n, result) => n + result.runs.length, 0);
  return review ? `${review} of ${total} screenshots need review` : `All ${total} screenshots match their baselines`;
};

export function vrtMarkdown(results: VrtBuildResult[], context: VrtArtifactContext = {}): string {
  const lines = [`## Visual regression: ${headline(results)}`, ''];
  const details = [
    context.commit && `Commit \`${context.commit.slice(0, 8)}\``,
    context.runUrl && `[workflow run](${context.runUrl})`,
  ].filter(Boolean);
  if (details.length) lines.push(details.join(' · '), '');
  if (!results.length) lines.push('No Visual Regression Tracker build ran.');

  for (const result of results) {
    const summary = summarize(result.runs);
    const counts = Object.entries(summary.byStatus)
      .map(([status, n]) => `${status}: ${n}`)
      .join(', ');
    lines.push(
      `### ${cell(stageOf(result.label))}`,
      '',
      `${summary.total} screenshots${counts ? ` (${counts})` : ''}${result.url ? ` · [open in VRT](${result.url})` : ''}`,
      '',
    );
    if (!result.runs.length) continue;
    lines.push('| | Screenshot | Variant | Status | Diff |', '|---|---|---|---|---|');
    for (const run of result.runs) {
      lines.push(
        `| ${ICON[run.status] ?? '•'} | ${cell(run.name)} | ${cell(variant(run))} | ${run.status} | ${percent(run.diffPercent)} |`,
      );
    }
    lines.push('');
  }
  lines.push('Baselines, screenshots and differences are in the **Visual regression gallery** artifact.');
  return `${lines.join('\n').trimEnd()}\n`;
}

const STYLE = `
  body { font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 24px; color: #1f2328; }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 17px; margin: 24px 0 8px; }
  .details { color: #59636e; margin: 0 0 16px; }
  section { border: 1px solid #d1d9e0; border-radius: 6px; margin: 0 0 16px; overflow: hidden; }
  section h3 { font-size: 15px; margin: 0; padding: 8px 12px; background: #f6f8fa; border-bottom: 1px solid #d1d9e0; }
  .images { display: grid; grid-template-columns: 1fr; gap: 12px; padding: 12px; }
  figure { margin: 0; } figcaption { color: #59636e; font-size: 12px; margin: 0 0 4px; }
  img { max-width: 100%; border: 1px solid #d1d9e0; border-radius: 6px; }
  .ok { color: #1a7f37; } .none { color: #59636e; padding: 12px; margin: 0; }
  @media (prefers-color-scheme: dark) {
    body { background: #0d1117; color: #e6edf3; } .details, figcaption, .none { color: #9198a1; }
    section, section h3, img { border-color: #3d444d; } section h3 { background: #151b23; } .ok { color: #3fb950; }
  }`;

/**
 * The gallery: every screenshot that needs review with its images; the ones that matched, listed. `images` holds
 * the bytes of each file name that could be fetched.
 */
export function vrtGalleryHtml(
  results: VrtBuildResult[],
  images: Map<string, Buffer>,
  context: VrtArtifactContext = {},
): string {
  const img = (name: string | null | undefined, caption: string) => {
    const bytes = name ? images.get(name) : undefined;
    return bytes
      ? `<figure><figcaption>${caption}</figcaption><img alt="${caption}" src="data:image/png;base64,${bytes.toString('base64')}"></figure>`
      : '';
  };
  const details = [
    context.commit && `Commit <code>${escapeHtml(context.commit.slice(0, 8))}</code>`,
    context.runUrl && `<a href="${escapeHtml(context.runUrl)}" target="_blank" rel="noopener">workflow run</a>`,
  ].filter(Boolean);
  const parts = [
    `<h1>Visual regression: ${escapeHtml(headline(results))}</h1>`,
    `<p class="details">${details.join(' · ')}</p>`,
  ];

  for (const result of results) {
    const { needsReview } = summarize(result.runs);
    parts.push(`<h2>${escapeHtml(redact(stageOf(result.label)))}</h2>`);
    for (const run of needsReview) {
      const figures = [
        img(run.baselineName, 'Baseline'),
        img(run.imageName, run.status === 'new' ? 'New screenshot' : 'Now'),
        img(run.diffName, 'Difference'),
      ].join('');
      parts.push(
        `<section><h3>${ICON[run.status]} ${escapeHtml(redact(run.name))} <small>${escapeHtml(run.status)}${run.diffPercent ? ` · ${percent(run.diffPercent)}` : ''}${variant(run) ? ` · ${escapeHtml(variant(run))}` : ''}</small></h3>${figures ? `<div class="images">${figures}</div>` : '<p class="none">No images available.</p>'}</section>`,
      );
    }
    const matched = result.runs.filter(run => !needsReview.includes(run));
    if (matched.length) {
      parts.push(`<p class="ok">✅ Matched: ${matched.map(run => escapeHtml(redact(run.name))).join(', ')}</p>`);
    }
    if (!result.runs.length) parts.push('<p class="none">No screenshots.</p>');
  }

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visual regression</title><style>${STYLE}</style></head>
<body>${parts.join('\n')}</body></html>
`;
}

/** The images the gallery shows: every file of the screenshots that need review. */
export function imagesToFetch(results: VrtBuildResult[]): string[] {
  const names = results.flatMap(result =>
    summarize(result.runs).needsReview.flatMap(run => [run.baselineName, run.imageName, run.diffName]),
  );
  return [...new Set(names.filter((name): name is string => Boolean(name)))];
}
