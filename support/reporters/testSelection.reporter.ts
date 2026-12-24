import { readFileSync } from 'node:fs';
import type { FullConfig, Reporter, Suite, TestCase, TestRun } from '@playwright/test/reporter';

import { ensureTagsCovered, selectTests } from '../testSelection';
import { selfMap } from '../testSelection/maps/self';

/**
 * Changed-files test selection as a reporter, using `reporter.preprocess()` (Playwright 1.62): it runs after the
 * config is resolved and before any test starts, and skips the tests the changed files can't affect. No separate
 * "work out the grep" step is needed:
 *
 *   CHANGED_FILES_PATH=changed.txt npx playwright test --add-reporter=./support/reporters/testSelection.reporter.ts
 *
 * Without CHANGED_FILES_PATH it does nothing. Serial suites (testRun.mode(), 1.65) are kept or skipped whole, since
 * their tests depend on each other.
 */
export default class TestSelectionReporter implements Reporter {
  printsToStdio(): boolean {
    return false;
  }

  async preprocess({ config, suite, testRun }: { config: FullConfig; suite: Suite; testRun: TestRun }): Promise<void> {
    const file = process.env.CHANGED_FILES_PATH;
    if (!file) return;
    const changed = readFileSync(file, 'utf8').split('\n');
    const decision = ensureTagsCovered(selectTests(process.env.TEST_SELECTION_REPO || selfMap.repo, changed));
    console.log(`Test selection: ${decision.mode}${decision.tags.length ? ` (${decision.tags.join(' ')})` : ''}`);
    if (decision.mode === 'full') return;

    const reason =
      decision.mode === 'skip'
        ? 'No changed file affects the E2E tests'
        : `Not affected by this change (${decision.grep})`;
    const selected = (test: TestCase) => decision.mode === 'subset' && decision.tags.some(tag => hasTag(test, tag));
    // Projects others depend on (setup) or tear down after: Playwright doesn't let a reporter change them.
    const fixedProjects = new Set(
      config.projects.flatMap(p => [...p.dependencies, ...(p.teardown ? [p.teardown] : [])]),
    );
    for (const unit of selectionUnits(suite, testRun, fixedProjects)) {
      const tests = 'allTests' in unit ? unit.allTests() : [unit];
      if (!tests.some(selected)) testRun.skip(unit, reason);
    }
  }
}

/** A tag in the test's tags or anywhere in its title path, matched as a whole word. */
export function hasTag(test: Pick<TestCase, 'tags' | 'titlePath'>, tag: string): boolean {
  if (test.tags.includes(tag)) return true;
  const word = new RegExp(`${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
  return test.titlePath().some(title => word.test(title));
}

/** Tests, except that a serial suite is one unit. Setup projects are left alone: Playwright can't change them. */
function* selectionUnits(suite: Suite, testRun: TestRun, fixedProjects: Set<string>): Generator<Suite | TestCase> {
  for (const child of suite.entries()) {
    if (child.type === 'test') yield child;
    else if (child.type === 'project' && fixedProjects.has(child.title)) continue;
    else if (child.type === 'describe' && testRun.mode(child) === 'serial') yield child;
    else yield* selectionUnits(child, testRun, fixedProjects);
  }
}
