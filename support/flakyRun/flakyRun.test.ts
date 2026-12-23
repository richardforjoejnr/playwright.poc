import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  chooseFlakySelection,
  countRuns,
  displayCommand,
  extractFlakyBlock,
  FULL_SUITE,
  flakyBlockChanged,
  flakyPlaywrightArgs,
  parseFlakySelection,
  resultsSummary,
  selectionSummary,
} from '.';

const root = path.resolve(__dirname, '../..');
const devicesSpec = 'tests/Inventory/Inventory.spec.ts';
const controllersSpec = 'tests/Login/Login.spec.ts';

describe('extractFlakyBlock', () => {
  it('returns the first flaky block of a PR description', () => {
    const body = ['Fixes the cart badge', '', '```flaky', '@cart', '```', '', '```flaky', '@checkout', '```'].join(
      '\n',
    );
    assert.equal(extractFlakyBlock(body), '@cart\n');
  });

  it('reads a block written with Windows line endings', () => {
    assert.equal(extractFlakyBlock('```flaky\r\n@cart\r\n```'), '@cart\r\n');
  });

  it('ignores other code blocks', () => {
    assert.equal(extractFlakyBlock('```ts\nconst flaky = true;\n```'), undefined);
  });
});

describe('flakyBlockChanged', () => {
  const body = (block?: string) =>
    ['Fixes the cart badge', '', '- [ ] Checked', ...(block === undefined ? [] : ['', '```flaky', block, '```'])].join(
      '\n',
    );

  it('is true when the block was added, removed or changed', () => {
    assert.equal(flakyBlockChanged(body(), body('@cart')), true);
    assert.equal(flakyBlockChanged(body('@cart'), body()), true);
    assert.equal(flakyBlockChanged(body('@cart'), body('@checkout')), true);
  });

  it('is false when only text outside the block changed', () => {
    assert.equal(flakyBlockChanged(body('@cart'), body('@cart').replace('[ ]', '[x]')), false);
    assert.equal(flakyBlockChanged(body(), body().replace('[ ]', '[x]')), false);
  });
});

describe('parseFlakySelection', () => {
  it('reads tags, spec paths with or without a line, and the repeat count', () => {
    const text = ['# Cart', '@cart', '', `${devicesSpec}`, `  ${controllersSpec}:182  `, 'repeat-each: 20'];
    assert.deepEqual(parseFlakySelection(text.join('\n'), root), {
      tags: ['@cart'],
      locations: [devicesSpec, `${controllersSpec}:182`],
      repeatEach: 20,
    });
  });

  it('defaults to five runs of each test', () => {
    assert.equal(parseFlakySelection('@cart', root).repeatEach, 5);
  });

  it('refuses anything that is not a tag, spec path or repeat count', () => {
    assert.throws(
      () => parseFlakySelection('@cart\n--workers=1', root),
      /Line 2 of the flaky selection, "--workers=1": expected a @tag/,
    );
    assert.throws(() => parseFlakySelection('@cart; rm -rf /', root), /Line 1/);
  });

  it('refuses paths outside tests/ and specs that do not exist', () => {
    assert.throws(() => parseFlakySelection('tests/../scripts/x.spec.ts', root), /must stay inside tests/);
    assert.throws(() => parseFlakySelection('tests/Nope.spec.ts', root), /no such spec file/);
  });

  it('refuses a repeat count outside 1 to 50', () => {
    assert.throws(() => parseFlakySelection('repeat-each: 0', root), /repeat-each must be 1 to 50/);
    assert.throws(() => parseFlakySelection('repeat-each: 51', root), /repeat-each must be 1 to 50/);
  });
});

describe('chooseFlakySelection', () => {
  const prBody = '```flaky\n@checkout\n```';

  it("prefers a manual run's inputs to the PR description", () => {
    assert.deepEqual(chooseFlakySelection({ tests: `@cart ${devicesSpec}`, repeatEach: '10', prBody }, root), {
      selection: { tags: ['@cart'], locations: [devicesSpec], repeatEach: 10 },
      source: 'the workflow inputs',
    });
  });

  it("uses the PR description's flaky block", () => {
    assert.deepEqual(chooseFlakySelection({ tests: '', repeatEach: '', prBody }, root), {
      selection: { tags: ['@checkout'], locations: [], repeatEach: 5 },
      source: "the PR description's flaky block",
    });
  });

  it('repeats the whole suite without a selection', () => {
    assert.deepEqual(chooseFlakySelection({ prBody: 'No block here' }, root).selection, FULL_SUITE);
  });
});

describe('flakyPlaywrightArgs', () => {
  it('runs the selected specs and tags with retries off', () => {
    assert.deepEqual(flakyPlaywrightArgs({ tags: ['@cart', '@checkout'], locations: [devicesSpec], repeatEach: 20 }), [
      'test',
      devicesSpec,
      '--grep',
      '@cart(?![\\w-])|@checkout(?![\\w-])',
      '--repeat-each=20',
      '--shuffle',
      '--retries=0',
    ]);
  });

  it('matches whole tags only', () => {
    const grep = new RegExp(flakyPlaywrightArgs({ ...FULL_SUITE, tags: ['@cart'] })[2] ?? '');
    assert.ok(grep.test('Cart badge @cart @regression'));
    assert.ok(!grep.test('Cart v2 @cart-v2'));
  });

  it('repeats the whole suite without tags or specs', () => {
    assert.deepEqual(flakyPlaywrightArgs(FULL_SUITE), ['test', '--repeat-each=5', '--shuffle', '--retries=0']);
  });
});

describe('countRuns', () => {
  it('counts the passes and failures of each test, failing tests first', () => {
    const file = path.join(root, devicesSpec);
    const runs = [
      { name: 'Pages', status: 'passed', filePath: file },
      { name: 'Filters', status: 'passed', filePath: file },
      { name: 'Filters', status: 'failed', filePath: file },
      { name: 'Pages', status: 'passed', filePath: file },
      { name: 'Filters', status: 'timedOut', filePath: file },
      { name: 'Skipped', status: 'skipped', filePath: file },
    ];
    assert.deepEqual(countRuns(runs, root), [
      { file: devicesSpec, title: 'Filters', passed: 1, failed: 2 },
      { file: devicesSpec, title: 'Pages', passed: 2, failed: 0 },
    ]);
  });
});

describe('displayCommand', () => {
  it('quotes the arguments a shell would read differently', () => {
    const args = flakyPlaywrightArgs({ tags: ['@cart'], locations: [`${devicesSpec}:12`], repeatEach: 20 });
    assert.equal(
      displayCommand(args),
      `npx playwright test ${devicesSpec}:12 --grep '@cart(?![\\w-])' --repeat-each=20 --shuffle --retries=0`,
    );
  });
});

describe('selectionSummary', () => {
  it('describes the selection, with the command to reproduce it', () => {
    const selection = { tags: ['@cart'], locations: [devicesSpec], repeatEach: 20 };
    assert.deepEqual(selectionSummary(selection, "the PR description's flaky block"), [
      '## Flakiness check',
      '',
      "**Selection:** the PR description's flaky block",
      '',
      '**Tags:** `@cart`',
      '',
      `**Specs:** \`${devicesSpec}\``,
      '',
      '**Each test runs:** 20 times, with retries off',
      '',
      '```sh',
      displayCommand(flakyPlaywrightArgs(selection)),
      '```',
    ]);
  });
});

describe('resultsSummary', () => {
  it('lists only the tests that failed at least once', () => {
    assert.deepEqual(
      resultsSummary(
        [
          { file: devicesSpec, title: 'Filters | combined', passed: 18, failed: 2 },
          { file: devicesSpec, title: 'Pages', passed: 20, failed: 0 },
        ],
        1,
      ),
      [
        '',
        '**1 of 2 test(s) passed every run.**',
        '',
        '| Test | Passed | Failed |',
        '| --- | ---: | ---: |',
        `| \`${devicesSpec}\` › Filters \\| combined | 18 | 2 |`,
      ],
    );
  });

  it('has no table when every test passed', () => {
    assert.deepEqual(resultsSummary([{ file: devicesSpec, title: 'Pages', passed: 20, failed: 0 }], 0), [
      '',
      '**1 of 1 test(s) passed every run.**',
    ]);
  });

  it('says when no test ran', () => {
    assert.deepEqual(resultsSummary([], 1), [
      '',
      '**No tests ran.** Playwright exited with code 1; check that the selection matches a test.',
    ]);
  });

  it('says when Playwright failed although every test passed', () => {
    assert.deepEqual(resultsSummary([{ file: devicesSpec, title: 'Pages', passed: 20, failed: 0 }], 1), [
      '',
      '**1 of 1 test(s) passed every run.**',
      '',
      '**Playwright exited with code 1 although no test failed.** See the job log.',
    ]);
  });
});

describe('flaky selection edge cases', () => {
  it('leaves out FLAKY_GREP_INVERT tests when given', () => {
    expect(flakyPlaywrightArgs(FULL_SUITE, '@destructive')).toEqual([
      'test',
      '--grep-invert',
      '@destructive',
      '--repeat-each=5',
      '--shuffle',
      '--retries=0',
    ]);
  });

  it('accepts repeat counts at both bounds and refuses just outside them', () => {
    expect(parseFlakySelection('repeat-each: 1', root).repeatEach).toBe(1);
    expect(parseFlakySelection('repeat-each:50', root).repeatEach).toBe(50);
    expect(() => parseFlakySelection('repeat-each: 0', root)).toThrow(/repeat-each must be 1 to 50/);
    expect(() => parseFlakySelection('repeat-each: 51', root)).toThrow(/repeat-each must be 1 to 50/);
  });

  it('refuses entries that only start or end like a valid one', () => {
    for (const line of [
      'x@cart',
      '@cart;',
      'see tests/Login/Login.spec.ts',
      'tests/Login/Login.spec.ts;',
      'xrepeat-each: 2',
      'repeat-each: 2x',
    ]) {
      expect(() => parseFlakySelection(line, root), line).toThrow(/Line 1/);
    }
  });

  it('only reads a flaky block that starts a line', () => {
    expect(extractFlakyBlock('see ```flaky\n@cart\n```')).toBeUndefined();
    expect(extractFlakyBlock('```flaky\n@cart\n  ```\nmore\n```')).toBe('@cart\n  ```\nmore\n');
  });

  it('uses the inputs when only one of them is set', () => {
    expect(chooseFlakySelection({ repeatEach: ' 3 ' }, root).selection).toEqual({
      tags: [],
      locations: [],
      repeatEach: 3,
    });
    expect(chooseFlakySelection({ tests: ' @cart  @smoke ' }, root).selection.tags).toEqual(['@cart', '@smoke']);
    expect(chooseFlakySelection({ tests: '  ', prBody: '```flaky\n@smoke\n```' }, root).source).toBe(
      "the PR description's flaky block",
    );
  });

  it('quotes only what the shell would mangle', () => {
    expect(displayCommand(['test', '@a|@b', "it's"])).toBe(`npx playwright test '@a|@b' 'it'\\''s'`);
  });
});
