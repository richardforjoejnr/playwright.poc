import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { selectionMaps } from './maps';
import { type Decision, MAX_SUBSET_AREAS, type RepoSelectionMap, type SelectionRule } from './types';

export type { Decision, RepoSelectionMap, SelectionRule } from './types';

/** Tests a selected run always leaves out (TEST_SELECTION_GREP_INVERT), e.g. `@destructive`. */
export const alwaysExcluded = (env: NodeJS.ProcessEnv = process.env) => env.TEST_SELECTION_GREP_INVERT?.trim() || '';

export function getSelectionMap(repo: string): RepoSelectionMap {
  const map = selectionMaps[repo];
  if (!map) {
    throw new Error(`No test-selection map for repo "${repo}" (known: ${Object.keys(selectionMaps).join(', ')})`);
  }
  return map;
}

function firstMatchingRule(rules: SelectionRule[], file: string): SelectionRule | undefined {
  return rules.find(rule => rule.paths.some(glob => path.matchesGlob(file, glob)));
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `--grep` pattern that selects any test carrying one of `tags`. */
export function grepForTags(tags: string[]): string {
  return tags.map(escapeRegExp).join('|');
}

/**
 * Decide which tests to run for a set of files changed in `repo`.
 *
 * - no map for `repo`              → `full`
 * - every file `ignore`d           → `skip`
 * - any file `full` or unmatched   → `full`
 * - more than MAX_SUBSET_AREAS     → `full`
 * - otherwise                      → `subset` with the union of the matched rules' tags
 */
export function selectTests(repo: string, changedFiles: string[]): Decision {
  const files = changedFiles.map(f => f.trim()).filter(Boolean);
  const reasons: string[] = [];
  const areas = new Set<string>();
  const tags = new Set<string>();
  let full = false;

  const fullDecision = (): Decision => ({ mode: 'full', areas: [], tags: [], grep: '', reasons });

  const map = selectionMaps[repo];
  if (!map) {
    reasons.push(
      `no selection map for "${repo}" (known: ${Object.keys(selectionMaps).join(', ')}) — running everything`,
    );
    return fullDecision();
  }
  const { rules } = map;
  if (files.length === 0) {
    reasons.push('no changed files supplied — running everything');
    return fullDecision();
  }

  for (const file of files) {
    const rule = firstMatchingRule(rules, file);
    if (!rule) {
      full = true;
      reasons.push(`${file} → no rule matched → full suite`);
    } else if ('run' in rule && rule.run === 'ignore') {
      reasons.push(`${file} → ${rule.name} → ignored`);
    } else if ('run' in rule) {
      full = true;
      reasons.push(`${file} → ${rule.name} → full suite`);
    } else {
      areas.add(rule.name);
      for (const t of rule.tags) tags.add(t);
      reasons.push(`${file} → ${rule.name} → ${rule.tags.join(' ')}`);
    }
  }

  if (full) return fullDecision();
  if (tags.size === 0) return { mode: 'skip', areas: [], tags: [], grep: '', reasons };
  if (areas.size > MAX_SUBSET_AREAS) {
    reasons.push(`${areas.size} areas affected (> ${MAX_SUBSET_AREAS}) → full suite`);
    return fullDecision();
  }
  const sortedTags = [...tags].sort();
  return { mode: 'subset', areas: [...areas].sort(), tags: sortedTags, grep: grepForTags(sortedTags), reasons };
}

function specFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return specFiles(full);
    return entry.name.endsWith('.spec.ts') ? [full] : [];
  });
}

/**
 * For each tag, the spec files that carry it (matched as a whole word, so `@Login` does not match `@LoginX`).
 */
export function tagCoverage(tags: string[], root = process.cwd()) {
  const specs = specFiles(path.resolve(root, 'tests')).map(f => path.relative(root, f));
  const contents = new Map(specs.map(f => [f, readFileSync(path.resolve(root, f), 'utf8')]));
  const byTag = new Map<string, string[]>(
    tags.map(tag => [
      tag,
      specs.filter(f => new RegExp(`${escapeRegExp(tag)}(?![A-Za-z0-9_-])`).test(contents.get(f) ?? '')),
    ]),
  );
  const untagged = specs.filter(f => !tags.some(tag => byTag.get(tag)?.includes(f)));
  return { byTag, untagged };
}

/** All area tags referenced by a repo's map. */
export function mappedTags(repo: string): string[] {
  const tags = new Set<string>();
  for (const rule of getSelectionMap(repo).rules) {
    if ('tags' in rule) for (const t of rule.tags) tags.add(t);
  }
  return [...tags].sort();
}

/**
 * Drop tags no spec carries, so a subset runs the tests that do exist.
 *
 */
export function ensureTagsCovered(decision: Decision, root = process.cwd()): Decision {
  if (decision.mode !== 'subset') return decision;
  const { byTag } = tagCoverage(decision.tags, root);
  const covered = decision.tags.filter(tag => (byTag.get(tag)?.length ?? 0) > 0);
  const empty = decision.tags.filter(tag => !covered.includes(tag));
  if (empty.length === 0) return decision;

  if (covered.length === 0) {
    return {
      mode: 'full',
      areas: [],
      tags: [],
      grep: '',
      reasons: [...decision.reasons, `no spec carries ${empty.join(', ')} → full suite`],
    };
  }

  return {
    ...decision,
    tags: covered,
    grep: grepForTags(covered),
    reasons: [...decision.reasons, `no spec carries ${empty.join(', ')} → dropped, running ${covered.join(' ')}`],
  };
}

/** Arguments for `playwright test` that run exactly what the decision selected. */
export function playwrightArgs(decision: Decision, project = 'chromium', exclude = alwaysExcluded()): string[] {
  const args: string[] = [];
  if (decision.mode === 'subset') args.push('--grep', decision.grep);
  if (exclude) args.push('--grep-invert', exclude);
  args.push(`--project=${project}`);
  return args;
}

/** Shell-quoted form of `playwrightArgs`, for logs and workflow outputs. */
export function playwrightCommand(decision: Decision, project = 'chromium', exclude = alwaysExcluded()): string {
  const quote = (s: string) => (/^[\w./=-]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`);
  return `playwright test ${playwrightArgs(decision, project, exclude).map(quote).join(' ')}`;
}

/**
 * The individual tests a decision selects, via `playwright test --list` (deduplicated, since
 * `repeatEach` multiplies the listing). Empty for `skip`. Requires the suite's dependencies.
 */
// Stryker disable all: shells out to Playwright; parseListOutput holds the logic and is unit tested.
export function listSelectedTests(decision: Decision, root = process.cwd(), project = 'chromium'): string[] {
  if (decision.mode === 'skip') return [];
  const output = execFileSync(
    'npx',
    ['playwright', 'test', '--list', '--reporter=line', ...playwrightArgs(decision, project)],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PLAYWRIGHT_REPEAT_EACH: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  );
  return parseListOutput(output);
}
// Stryker restore all

/** The test lines of `playwright test --list` output, once each. */
export function parseListOutput(output: string): string[] {
  const tests = output
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('[') && line.includes(' › '));
  return [...new Set(tests)];
}
