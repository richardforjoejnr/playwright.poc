import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { aaaViolations, codeOf, ruleViolations } from './specRules';

/**
 * The suite's architecture rules, enforced: specs read as user journeys and talk only to page objects and fixtures;
 * locators, page access and assertions on UI live in support/pages and support/components. A spec that breaks a rule
 * fails here, in the unit tests, before any browser starts.
 */

const ROOT = path.resolve(__dirname, '..', '..');

function files(dir: string, match: RegExp): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile() && match.test(entry.name))
    .map(entry => path.relative(ROOT, path.join(entry.parentPath, entry.name)))
    .sort();
}

describe('architecture: specs use page objects only', () => {
  const specs = files('tests', /\.ts$/);

  it('finds the specs', () => {
    expect(specs.length).toBeGreaterThan(5);
  });

  it.each(specs)('%s', file => {
    expect(ruleViolations(readFileSync(path.join(ROOT, file), 'utf8'))).toEqual([]);
  });
});

describe('architecture: every test is laid out as Arrange, Act, Assert', () => {
  it.each(files('tests', /\.ts$/))('%s', file => {
    expect(aaaViolations(readFileSync(path.join(ROOT, file), 'utf8'))).toEqual([]);
  });

  it('accepts the three sections in order, a combined Act + Assert, and notes after a section', () => {
    const source = [
      "test('a', async () => {\n  // Arrange: a visitor\n  // Act\n  await x();\n  // Assert\n  await y();\n});",
      'test.skip(`b`, async () => {\n  // Arrange\n  await a();\n  // Act + Assert: blocked\n  await b();\n});',
      "setup('c', async () => {\n  // Arrange\n  // Act\n  // Assert\n});",
    ].join('\n');
    expect(aaaViolations(source)).toEqual([]);
  });

  it('names each test that is missing a section or has them out of order', () => {
    const source = [
      "test.describe('Feature', () => {",
      "  test('no sections', async () => { await x(); });",
      "  test('no arrange', async () => {\n    // Act\n    // Assert\n  });",
      "  test('assert before act', async () => {\n    // Arrange\n    // Assert\n    // Act\n  });",
      "  test('fine', async () => {\n    // Arrange\n    // Act\n    // Assert\n  });",
      '  test.beforeEach(async () => {});',
      '});',
    ].join('\n');
    expect(aaaViolations(source)).toEqual(['no sections', 'no arrange', 'assert before act']);
  });
});

describe('architecture: page objects and components', () => {
  const sources = [...files('support/pages', /\.page\.ts$/), ...files('support/components', /\.component\.ts$/)];

  it.each(sources)('%s waits on states, never on timers', file => {
    expect(codeOf(readFileSync(path.join(ROOT, file), 'utf8'))).not.toMatch(/waitForTimeout|setTimeout\(|\bsleep\(/);
  });

  it.each(files('support/components', /\.component\.ts$/).filter(f => !f.endsWith('Base.component.ts')))(
    '%s extends BaseComponent and does not create other components',
    file => {
      const code = codeOf(readFileSync(path.join(ROOT, file), 'utf8'));
      expect(code).toMatch(/extends BaseComponent\b/);
      expect(code).not.toMatch(/new \w+Component\(/);
    },
  );
});

describe('the rules catch what they should', () => {
  it.each([
    ["test('x', async ({ page, loginPage }) => {})", 'no `page` fixture: use page objects'],
    ["test('x', async ({ loginPage, page }) => {})", 'no `page` fixture: use page objects'],
    ["await guest.page.goto('/inventory.html');", 'no `page.` calls: use page objects'],
    [
      "await inventoryPage.products.product('x').getByRole('button').click();",
      'no locators: define them in a page object or component',
    ],
    ["await loginPage.root.locator('form').click();", 'no locators: define them in a page object or component'],
    ['const x = await thing.evaluate(() => window.x);', 'no evaluate: add a pageState method'],
    ['await something.waitForTimeout(500);', 'no fixed waits: wait on a state with a should… method'],
    ['await expect(loginPage.form.root).toBeVisible();', 'no expect on UI: use a should… verification'],
    [
      'await expect.soft(inventoryPage.header.cartBadge).toHaveText("1");',
      'no expect on UI: use a should… verification',
    ],
    [
      "test('lists six products @smoke', async () => {})",
      'no tags in titles: pass them as { tag } so the title reads as a sentence',
    ],
    [
      'test.describe("Login @login", () => {})',
      'no tags in titles: pass them as { tag } so the title reads as a sentence',
    ],
    [
      "test('should show an error', async () => {})",
      'name the behaviour, not the check: titles do not start with should, verify, check or test that',
    ],
    [
      "test.describe('Verify login', () => {})",
      'name the behaviour, not the check: titles do not start with should, verify, check or test that',
    ],
  ])('%s', (source, rule) => {
    expect(ruleViolations(source)).toContain(rule);
  });

  it.each([
    'await inventoryPage.pageState.shouldBlock(url);',
    'expect(names).toEqual([...names].sort());',
    'await loginPage.form.shouldLookLike("login-form.webp", { mask: [inventoryPage.header.cartBadge] });',
    '// page.goto would be wrong here\nawait loginPage.visit();',
    '/** e.g. getByRole(...) */ await loginPage.visit();',
    "const url = 'https://example.com/a//b';",
    "test('a shopper signs in', { tag: '@smoke' }, async () => {})",
    "test.describe('Signing in', { tag: ['@login', '@smoke'] }, () => {})",
    "test('a shopper who types the wrong password is refused', async () => {})",
    "await loginPage.shouldShowError('Sorry, this user has been locked out.');",
    "test.describe('Test data is cleaned up after each test', () => {})",
  ])('allows %s', source => {
    expect(ruleViolations(source)).toEqual([]);
  });
});
