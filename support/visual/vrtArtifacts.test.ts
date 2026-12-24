import { describe, expect, it } from 'vitest';
import type { VrtTestRun } from './vrtApi';
import { imagesToFetch, stageOf, type VrtBuildResult, vrtGalleryHtml, vrtMarkdown } from './vrtArtifacts';

const run = (name: string, status: VrtTestRun['status'], extra: Partial<VrtTestRun> = {}): VrtTestRun => ({
  id: `id-${name}`,
  name,
  status,
  browser: 'chromium',
  ...extra,
});

const changed = run('Inventory header', 'unresolved', {
  diffPercent: 1.739,
  viewport: '1280x720',
  baselineName: 'base.png',
  imageName: 'now.png',
  diffName: 'diff.png',
});
const results: VrtBuildResult[] = [
  { label: 'gh-12-1-compare', runs: [run('Login form', 'ok', { diffPercent: 0 }), run('Cart', 'autoApproved')] },
  {
    label: 'gh-12-1-change',
    runs: [changed, run('New page', 'new', { imageName: 'fresh.png' }), run('Login form', 'ok')],
  },
];

describe('stageOf', () => {
  it.each([
    ['gh-12-1-compare', 'compare'],
    ['gh-12-3-change-detection', 'change-detection'],
    ['local-2026-12-24', 'local-2026-12-24'],
    ['gh-12-compare', 'gh-12-compare'],
    ['xgh-12-1-compare', 'xgh-12-1-compare'],
  ])('%s -> %s', (label, stage) => {
    expect(stageOf(label)).toBe(stage);
  });
});

describe('vrtMarkdown', () => {
  it('summarises each build with a row per screenshot', () => {
    expect(vrtMarkdown(results, { commit: '0123456789abcdef', runUrl: 'https://run' })).toBe(
      [
        '## Visual regression: 2 of 5 screenshots need review',
        '',
        'Commit `01234567` · [workflow run](https://run)',
        '',
        '### compare',
        '',
        '2 screenshots (ok: 1, autoApproved: 1)',
        '',
        '| | Screenshot | Variant | Status | Diff |',
        '|---|---|---|---|---|',
        '| ✅ | Login form | chromium | ok | 0.00% |',
        '| ✅ | Cart | chromium | autoApproved |  |',
        '',
        '### change',
        '',
        '3 screenshots (unresolved: 1, new: 1, ok: 1)',
        '',
        '| | Screenshot | Variant | Status | Diff |',
        '|---|---|---|---|---|',
        '| ❌ | Inventory header | chromium, 1280x720 | unresolved | 1.74% |',
        '| 🆕 | New page | chromium | new |  |',
        '| ✅ | Login form | chromium | ok |  |',
        '',
        'Baselines, screenshots and differences are in the **Visual regression gallery** artifact.',
        '',
      ].join('\n'),
    );
  });

  it('says when everything matched, links a hosted build, and escapes pipes and secrets in names', () => {
    const md = vrtMarkdown([
      {
        label: 'Visual regression',
        url: 'https://vrt.example.com/p?buildId=b',
        runs: [run('a | b ?token=abc123', 'ok')],
      },
    ]);
    expect(md).toContain('## Visual regression: All 1 screenshots match their baselines');
    expect(md).toContain('1 screenshots (ok: 1) · [open in VRT](https://vrt.example.com/p?buildId=b)');
    expect(md).toContain('| ✅ | a \\| b ?token=<redacted> | chromium | ok |  |');
    expect(md).not.toContain('Commit');
  });

  it('handles no builds, and a build without screenshots', () => {
    expect(vrtMarkdown([])).toContain('No Visual Regression Tracker build ran.');
    const md = vrtMarkdown([{ label: 'empty', runs: [] }]);
    expect(md).toContain('### empty\n\n0 screenshots\n\nBaselines');
    expect(md).not.toContain('| |');
  });

  it('marks rejected screenshots', () => {
    expect(vrtMarkdown([{ label: 'x', runs: [run('Rejected', 'failed')] }])).toContain(
      '| ⛔ | Rejected | chromium | failed |  |',
    );
  });
});

describe('vrtGalleryHtml', () => {
  const images = new Map([
    ['base.png', Buffer.from('BASE')],
    ['now.png', Buffer.from('NOW')],
    ['diff.png', Buffer.from('DIFF')],
  ]);

  it('inlines baseline, now and difference for each screenshot to review, and lists the matches', () => {
    const html = vrtGalleryHtml(results, images, { commit: '0123456789', runUrl: 'https://run?x=1&y=2' });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<h1>Visual regression: 2 of 5 screenshots need review</h1>');
    expect(html).toContain('Commit <code>01234567</code> · <a href="https://run?x=1&amp;y=2"');
    expect(html).toContain('<h2>compare</h2>');
    expect(html).toContain('✅ Matched: Login form, Cart');
    expect(html).toContain('❌ Inventory header <small>unresolved · 1.74% · chromium, 1280x720</small>');
    expect(html).toContain(
      `<figcaption>Baseline</figcaption><img alt="Baseline" src="data:image/png;base64,${Buffer.from('BASE').toString('base64')}">`,
    );
    expect(html).toContain(
      `<figcaption>Now</figcaption><img alt="Now" src="data:image/png;base64,${Buffer.from('NOW').toString('base64')}">`,
    );
    expect(html).toContain(
      `<figcaption>Difference</figcaption><img alt="Difference" src="data:image/png;base64,${Buffer.from('DIFF').toString('base64')}">`,
    );
    // A new screenshot whose image couldn't be fetched says so
    expect(html).toContain('🆕 New page <small>new · chromium</small></h3><p class="none">No images available.</p>');
  });

  it('labels a new screenshot as such, escapes HTML, and handles an empty build', () => {
    const html = vrtGalleryHtml(
      [
        { label: '<b>x</b>', runs: [run('<script>', 'new', { imageName: 'n.png', browser: null })] },
        { label: 'empty', runs: [] },
      ],
      new Map([['n.png', Buffer.from('N')]]),
    );
    expect(html).toContain('<h2>&lt;b&gt;x&lt;/b&gt;</h2>');
    expect(html).toContain('🆕 &lt;script&gt; <small>new</small>');
    expect(html).toContain('<figcaption>New screenshot</figcaption>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<h2>empty</h2>\n<p class="none">No screenshots.</p>');
    expect(html).not.toContain('<p class="details">Commit');
  });
});

describe('imagesToFetch', () => {
  it('lists each image of the screenshots to review, once', () => {
    const again = { label: 'again', runs: [changed] };
    expect(imagesToFetch([...results, again])).toEqual(['base.png', 'now.png', 'diff.png', 'fresh.png']);
  });

  it('is empty when everything matched', () => {
    expect(imagesToFetch([{ label: 'x', runs: [run('a', 'ok', { imageName: 'a.png' })] }])).toEqual([]);
  });
});
