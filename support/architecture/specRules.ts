/**
 * The suite's architecture rules, as data: what a spec may not contain, and why. Checked by
 * support/architecture/architecture.test.ts against every file under tests/; kept here so the test file only runs checks.
 */

/** The code without comments, so a rule's own explanation (or an example in JSDoc) doesn't trip it. */
export function codeOf(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

export const SPEC_RULES: Array<{ rule: string; pattern: RegExp }> = [
  { rule: 'no `page` fixture: use page objects', pattern: /[{,]\s*page\s*[,}]/ },
  { rule: 'no `page.` calls: use page objects', pattern: /\bpage\.(?!pageState\b)/ },
  {
    rule: 'no locators: define them in a page object or component',
    pattern: /\bgetBy(Role|TestId|Text|Label|Placeholder|AltText|Title)\(|\.locator\(|\bframeLocator\(|\.\$\$?\(/,
  },
  { rule: 'no evaluate: add a pageState method', pattern: /\.evaluate(Handle)?\(/ },
  { rule: 'no fixed waits: wait on a state with a should… method', pattern: /waitForTimeout|setTimeout\(|\bsleep\(/ },
  {
    rule: 'no expect on UI: use a should… verification',
    pattern: /expect(\.soft)?\(\s*[\w.]*(Page|Component|\.root)\b/,
  },
];

/** A test or describe title as written: `test('…'`, `test.describe("…"`, `setup(\`…\``. */
const TITLE = String.raw`\b(?:test|setup|teardown)(?:\.\w+)*\(\s*([\x60'"])`;

SPEC_RULES.push(
  {
    rule: 'no tags in titles: pass them as { tag } so the title reads as a sentence',
    pattern: new RegExp(`${TITLE}(?:(?!\\1).)*?@\\w`),
  },
  {
    rule: 'name the behaviour, not the check: titles do not start with should, verify, check or test that',
    pattern: new RegExp(`${TITLE}\\s*(?:should|verify|check|tests?\\s+(?:that|if|whether))\\b`, 'i'),
  },
);

export function ruleViolations(source: string): string[] {
  const code = codeOf(source);
  return SPEC_RULES.filter(({ pattern }) => pattern.test(code)).map(({ rule }) => rule);
}

/** Where each test starts: `test('…'`, `test.only('…'`, `setup(\`…\``; not describe, use, beforeEach or step. */
const TEST_START = /\b(?:test|setup|teardown)(?:\.(?:only|skip|fixme|fail|slow))?\(\s*([`'"])((?:(?!\1).)*)\1/g;

/**
 * Tests that don't lay out Arrange, Act and Assert, in that order, as `// Arrange`, `// Act` and `// Assert` comments
 * (`// Act + Assert` where the check is the action, e.g. "the request is blocked"). Each section may say what it
 * holds: `// Arrange: a visitor without a session`. Returns the titles of the tests that don't.
 */
export function aaaViolations(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const starts = [...code.matchAll(TEST_START)];
  return starts.flatMap((match, i) => {
    const body = code.slice(match.index, starts[i + 1]?.index ?? code.length);
    const at = (pattern: RegExp) => body.search(pattern);
    const arrange = at(/\/\/\s*Arrange\b/);
    const combined = at(/\/\/\s*Act\s*\+\s*Assert\b/);
    const act = combined >= 0 ? combined : at(/\/\/\s*Act\b(?!\s*\+)/);
    const assert = combined >= 0 ? combined : at(/\/\/\s*Assert\b/);
    const inOrder = arrange >= 0 && act > arrange && assert >= act;
    return inOrder ? [] : [match[2] ?? ''];
  });
}
