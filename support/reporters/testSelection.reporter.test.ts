import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FullConfig, Suite, TestCase, TestRun } from '@playwright/test/reporter';
import { afterEach, describe, expect, it, vi } from 'vitest';

import TestSelectionReporter, { hasTag } from './testSelection.reporter';

type Node = { type: string; title: string; children?: Node[]; tags?: string[]; mode?: 'serial' | 'default' };

/** A minimal stand-in for Playwright's suite tree. */
function tree(node: Node, parents: string[] = []): Suite | TestCase {
  const titles = [...parents, node.title];
  if (node.type === 'test') {
    return { type: 'test', title: node.title, tags: node.tags ?? [], titlePath: () => titles } as unknown as TestCase;
  }
  const children = (node.children ?? []).map(child => tree(child, titles));
  const suite = {
    type: node.type,
    title: node.title,
    mode: node.mode ?? 'default',
    entries: () => children,
    allTests: (): TestCase[] =>
      children.flatMap(child => (child.type === 'test' ? [child as TestCase] : (child as Suite).allTests())),
  };
  return suite as unknown as Suite;
}

const root = tree({
  type: 'root',
  title: '',
  children: [
    { type: 'project', title: 'setup', children: [{ type: 'test', title: 'sign in' }] },
    {
      type: 'project',
      title: 'chromium',
      children: [
        {
          type: 'file',
          title: 'Login.spec.ts',
          children: [
            { type: 'test', title: 'signs in', tags: ['@login'] },
            { type: 'test', title: 'untagged' },
          ],
        },
        {
          type: 'describe',
          title: 'Checkout @cart',
          mode: 'serial',
          children: [
            { type: 'test', title: 'step one', tags: ['@cart'] },
            { type: 'test', title: 'step two' },
          ],
        },
      ],
    },
  ],
}) as Suite;

const config = {
  projects: [
    { name: 'chromium', dependencies: ['setup'] },
    { name: 'setup', dependencies: [] },
  ],
};

function runWith(files: string[]) {
  const dir = mkdtempSync(path.join(tmpdir(), 'selection-'));
  const list = path.join(dir, 'changed.txt');
  writeFileSync(list, files.join('\n'));
  vi.stubEnv('CHANGED_FILES_PATH', list);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const skipped: string[] = [];
  const testRun = {
    skip: (unit: Suite | TestCase) => skipped.push(unit.title),
    mode: (suite: Suite) => (suite as unknown as { mode: 'serial' | 'default' }).mode,
  } as unknown as TestRun;
  return new TestSelectionReporter()
    .preprocess({ config: config as unknown as FullConfig, suite: root, testRun })
    .then(() => {
      rmSync(dir, { recursive: true, force: true });
      return skipped;
    });
}

describe('TestSelectionReporter', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('does nothing without a changed-files list', async () => {
    const testRun = { skip: vi.fn() } as unknown as TestRun;
    await new TestSelectionReporter().preprocess({ config: config as unknown as FullConfig, suite: root, testRun });
    expect(testRun.skip).not.toHaveBeenCalled();
  });

  it('skips tests without the selected tags, keeping serial suites whole and setup alone', async () => {
    expect(await runWith(['support/pages/Login.page.ts'])).toEqual(['untagged', 'Checkout @cart']);
    expect(await runWith(['support/pages/Cart.page.ts'])).toEqual(['signs in', 'untagged']);
  });

  it('skips every test when nothing relevant changed, and none for a full run', async () => {
    expect(await runWith(['README.md'])).toEqual(['signs in', 'untagged', 'Checkout @cart']);
    expect(await runWith(['playwright.config.ts'])).toEqual([]);
  });

  it('matches tags from the title path as whole words', () => {
    const test = (title: string) => ({ tags: [], titlePath: () => ['', 'chromium', title] });
    expect(hasTag(test('Cart @cart'), '@cart')).toBe(true);
    expect(hasTag(test('Cart @cart-v2'), '@cart')).toBe(false);
  });
});
