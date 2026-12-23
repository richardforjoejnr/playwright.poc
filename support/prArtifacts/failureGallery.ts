import { escapeHtml } from './escapeHtml';
import type { RunSummary } from './runSummary';

const STYLE = `
  body { font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 24px; color: #1f2328; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .details, .runs { color: #59636e; }
  .details { margin: 0 0 16px; }
  .warning { background: #fff8c5; border: 1px solid #d4a72c; border-radius: 6px; padding: 8px 12px; margin: 0 0 16px; }
  section { border: 1px solid #d1d9e0; border-radius: 6px; margin: 0 0 16px; overflow: hidden; }
  section h2 { font-size: 15px; margin: 0; padding: 8px 12px; background: #f6f8fa; border-bottom: 1px solid #d1d9e0; }
  section div { padding: 12px; }
  .runs { margin: 0 0 8px; }
  pre { background: #f6f8fa; border-radius: 6px; padding: 8px; overflow-x: auto; white-space: pre-wrap; margin: 0 0 8px; font-size: 12px; }
  img { max-width: 100%; border: 1px solid #d1d9e0; border-radius: 6px; margin: 0 0 8px; }
  summary { cursor: pointer; color: #0969da; }
  @media (prefers-color-scheme: dark) {
    body { background: #0d1117; color: #e6edf3; }
    .details, .runs { color: #9198a1; }
    .warning { background: #3b2e00; border-color: #9e6a03; }
    section, section h2, img { border-color: #3d444d; }
    section h2, pre { background: #151b23; }
    summary { color: #4493f8; }
  }`;

/**
 * The "Playwright failure gallery" artifact: one self-contained page, with screenshots inline as data URIs, since
 * GitHub's sandboxed artifact viewer loads nothing else. `readScreenshot` returns a screenshot's bytes by report path.
 */
export function failureGalleryHtml(
  summary: RunSummary,
  readScreenshot: (reportPath: string) => Buffer | undefined,
): string {
  const details = [
    summary.commit &&
      `Commit <code>${summary.commit}</code>${summary.base ? ` on base <code>${summary.base}</code>` : ''}`,
    summary.duration && `ran ${summary.duration}`,
    summary.runUrl && `<a href="${escapeHtml(summary.runUrl)}" target="_blank" rel="noopener">workflow run</a>`,
  ].filter(Boolean);
  const parts = [`<h1>${escapeHtml(summary.title)}</h1>`, `<p class="details">${details.join(' · ')}</p>`];
  if (summary.reportUrl && summary.failingTests.length) {
    parts.push(
      `<p>Traces: Site available <a href="${escapeHtml(summary.reportUrl)}" target="_blank" rel="noopener">here</a> (right-click it and choose <b>Open link in new tab</b>; or copy <code>${escapeHtml(summary.reportUrl)}</code>). Open a failing test there and click <b>View trace</b>.</p>`,
    );
  }

  if (summary.warnings.length) {
    parts.push(`<p class="warning">⚠️ ${summary.warnings.map(escapeHtml).join('<br>')}</p>`);
  }
  for (const error of summary.setupErrors) {
    parts.push(`<section><h2>Failed outside any test</h2><div><pre>${escapeHtml(error)}</pre></div></section>`);
  }
  if (summary.allPassed) parts.push('<p>Every test passed.</p>');

  for (const test of summary.failingTests) {
    const body = [];
    if (test.failedRuns > 1) body.push(`<p class="runs">Failed in ${test.failedRuns} runs; the first is shown.</p>`);
    body.push(`<pre>${escapeHtml(test.error)}</pre>`);
    const image = test.screenshot && readScreenshot(test.screenshot.path);
    if (test.screenshot && image) {
      body.push(
        `<img alt="Screenshot when it failed" src="data:${test.screenshot.contentType};base64,${image.toString('base64')}">`,
      );
    }
    for (const { name, text } of test.diagnostics) {
      body.push(`<details><summary>${escapeHtml(name)}</summary><pre>${escapeHtml(text)}</pre></details>`);
    }
    parts.push(
      `<section><h2>❌ <code>${escapeHtml(test.location)}</code> › ${escapeHtml(test.title)}</h2><div>${body.join('')}</div></section>`,
    );
  }
  if (summary.moreFailingTests) {
    parts.push(`<p>… and ${summary.moreFailingTests} more failing tests. See the workflow run for all of them.</p>`);
  }

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(summary.title)}</title><style>${STYLE}</style></head>
<body>${parts.join('\n')}</body></html>
`;
}
