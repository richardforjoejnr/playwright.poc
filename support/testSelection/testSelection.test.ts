import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  alwaysExcluded,
  ensureTagsCovered,
  grepForTags,
  mappedTags,
  parseListOutput,
  playwrightArgs,
  playwrightCommand,
  selectTests,
  tagCoverage,
} from '.';
import type { Decision } from './types';

const repo = 'playwright.poc';
const root = path.resolve(__dirname, '../..');

describe('selectTests', () => {
  it('runs everything for a repo with no map, or no changed files', () => {
    expect(selectTests('unknown-repo', ['a.ts'])).toMatchObject({ mode: 'full', tags: [], grep: '' });
    expect(selectTests('unknown-repo', ['a.ts']).reasons[0]).toMatch(/no selection map for "unknown-repo"/);
    expect(selectTests(repo, [' ', ''])).toMatchObject({ mode: 'full' });
  });

  it('skips when every file is ignored', () => {
    const decision = selectTests(repo, ['README.md', 'docs/USING_EMAIL.md', 'support/auth/session.test.ts']);
    expect(decision).toMatchObject({ mode: 'skip', tags: [], grep: '' });
    expect(decision.reasons).toEqual([
      'README.md → docs and housekeeping → ignored',
      'docs/USING_EMAIL.md → docs and housekeeping → ignored',
      'support/auth/session.test.ts → unit tests and their tooling → ignored',
    ]);
  });

  it('selects the union of the matched areas tags, sorted', () => {
    const decision = selectTests(repo, [
      'tests/Inventory/Inventory.spec.ts',
      ' support/pages/Login.page.ts ',
      'README.md',
    ]);
    expect(decision).toEqual({
      mode: 'subset',
      areas: ['inventory', 'login'],
      tags: ['@cart', '@inventory', '@login'],
      grep: '@cart|@inventory|@login',
      reasons: [
        'tests/Inventory/Inventory.spec.ts → inventory → @inventory @cart',
        'support/pages/Login.page.ts → login → @login',
        'README.md → docs and housekeeping → ignored',
      ],
    });
  });

  it('runs everything when any file matches no rule', () => {
    const decision = selectTests(repo, ['support/pages/Login.page.ts', 'tsconfig.json']);
    expect(decision).toMatchObject({ mode: 'full', areas: [], tags: [] });
    expect(decision.reasons).toContain('tsconfig.json → no rule matched → full suite');
  });
});

describe('ensureTagsCovered', () => {
  const subset = (tags: string[]): Decision => ({
    mode: 'subset',
    areas: ['x'],
    tags,
    grep: grepForTags(tags),
    reasons: [],
  });

  it('keeps a subset whose tags all exist', () => {
    const decision = subset(['@login']);
    expect(ensureTagsCovered(decision, root)).toBe(decision);
  });

  it('drops tags no spec carries', () => {
    expect(ensureTagsCovered(subset(['@login', '@nowhere']), root)).toMatchObject({
      mode: 'subset',
      tags: ['@login'],
      grep: '@login',
      reasons: ['no spec carries @nowhere → dropped, running @login'],
    });
  });

  it('falls back to the full suite when no tag is carried', () => {
    expect(ensureTagsCovered(subset(['@nowhere']), root)).toMatchObject({ mode: 'full', tags: [], grep: '' });
  });

  it('leaves full and skip decisions alone', () => {
    const skip: Decision = { mode: 'skip', areas: [], tags: [], grep: '', reasons: [] };
    expect(ensureTagsCovered(skip, root)).toBe(skip);
  });
});

describe('tagCoverage', () => {
  it('matches whole tags only, and lists specs no tag covers', () => {
    const { byTag, untagged } = tagCoverage(['@login', '@log'], root);
    expect(byTag.get('@login')).toEqual(['tests/Login/Login.spec.ts']);
    expect(byTag.get('@log')).toEqual([]);
    expect(untagged).toContain('tests/Inventory/Inventory.spec.ts');
  });
});

describe('the Playwright command', () => {
  const subset: Decision = {
    mode: 'subset',
    areas: [],
    tags: ['@a.b'],
    grep: grepForTags(['@a.b', '@c']),
    reasons: [],
  };
  const full: Decision = { mode: 'full', areas: [], tags: [], grep: '', reasons: [] };

  it('escapes tags for the grep', () => {
    expect(grepForTags(['@a.b', '@c'])).toBe('@a\\.b|@c');
  });

  it('greps a subset, excludes what must never run, and names the project', () => {
    expect(playwrightArgs(subset, 'chromium', '@destructive')).toEqual([
      '--grep',
      '@a\\.b|@c',
      '--grep-invert',
      '@destructive',
      '--project=chromium',
    ]);
    expect(playwrightArgs(full, 'firefox', '')).toEqual(['--project=firefox']);
  });

  it('quotes what the shell would mangle', () => {
    expect(playwrightCommand(subset, 'chromium', '')).toBe('playwright test --grep "@a\\.b|@c" --project=chromium');
  });

  it('lists every tag the map uses', () => {
    expect(mappedTags(repo)).toEqual(['@cart', '@email', '@inventory', '@login', '@multi-user', '@performance']);
    expect(() => mappedTags('nope')).toThrow(/No test-selection map for repo "nope"/);
  });
});

describe('more selection rules', () => {
  it('runs everything for a framework-core file, naming the rule', () => {
    const decision = selectTests(repo, ['support/fixtures/index.ts']);
    expect(decision.mode).toBe('full');
    expect(decision.reasons).toEqual(['support/fixtures/index.ts → framework core → full suite']);
  });

  it('runs everything when more than five areas changed', () => {
    const files = [
      'tests/Login/a.spec.ts',
      'tests/Inventory/a.spec.ts',
      'support/pages/Cart.page.ts',
      'tests/Email/a.spec.ts',
      'tests/MultiUser/a.spec.ts',
      'tests/Performance/a.spec.ts',
    ];
    const decision = selectTests(repo, files);
    expect(decision.mode).toBe('full');
    expect(decision.reasons.at(-1)).toBe('6 areas affected (> 5) → full suite');
    expect(selectTests(repo, files.slice(0, 5)).mode).toBe('subset');
  });

  it('reads the excluded tags from the environment', () => {
    expect(alwaysExcluded({ TEST_SELECTION_GREP_INVERT: ' @destructive ' })).toBe('@destructive');
    expect(alwaysExcluded({})).toBe('');
  });

  it('parses the test lines of a --list run once each', () => {
    const output = [
      'Listing tests:',
      '  [chromium] › Login/Login.spec.ts:14:3 › Login › signs in',
      '  [chromium] › Login/Login.spec.ts:14:3 › Login › signs in',
      '  [chromium] no separator',
      'Total: 2 tests in 1 file',
    ].join('\n');
    expect(parseListOutput(output)).toEqual(['[chromium] › Login/Login.spec.ts:14:3 › Login › signs in']);
  });
});
