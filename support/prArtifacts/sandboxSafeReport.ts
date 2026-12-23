import { escapeHtml } from './escapeHtml';

// GitHub shows HTML artifacts in an iframe sandboxed with only allow-scripts, where reading localStorage or
// sessionStorage throws. Playwright's report reads localStorage on start, so without this it renders blank.
const STORAGE_FALLBACK = `<script>(() => {
  const memoryStorage = () => {
    const items = new Map();
    return {
      getItem: key => (items.has(key) ? items.get(key) : null),
      setItem: (key, value) => items.set(key, String(value)),
      removeItem: key => items.delete(key),
      clear: () => items.clear(),
      key: index => [...items.keys()][index] ?? null,
      get length() { return items.size; },
    };
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    try { window[name]; } catch { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); }
  }
})();</script>`;

// Traces can't open in GitHub's viewer, so the report points to its copy on static hosting, where they do
const traceNotice = (reportUrl: string) =>
  `<p style="margin:0;padding:8px 16px;background:#fff8c5;color:#1f2328;border-bottom:1px solid #d4a72c;font:14px/1.5 system-ui,sans-serif">` +
  `Traces don't open here. Site available <a href="${escapeHtml(reportUrl)}" target="_blank" rel="noopener">here</a>` +
  ` for the trace (right-click it and choose <b>Open link in new tab</b>; or copy <code>${escapeHtml(reportUrl)}</code>).` +
  ' Open the failing test there and click <b>View trace</b>.</p>';

/**
 * The Playwright report made to render in GitHub's viewer, with an in-memory storage fallback first in <head>. Given
 * `reportUrl`, it starts <body> with a link to the hosted report for traces.
 */
export function sandboxSafeReport(html: string, reportUrl?: string): string {
  if (!/<head[^>]*>/i.test(html)) throw new Error('The report has no <head> to add the storage fallback to');
  const withStorage = html.replace(/<head[^>]*>/i, head => `${head}${STORAGE_FALLBACK}`);
  if (!reportUrl) return withStorage;
  return withStorage.replace(/<body[^>]*>/i, body => `${body}${traceNotice(reportUrl)}`);
}
