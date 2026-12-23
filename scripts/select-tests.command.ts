#!/usr/bin/env node
/**
 * Change-based test selection CLI.
 *
 *   npm run select-tests -- --files support/pages/Login.page.ts,README.md
 *   git diff --name-only origin/main... | npm run select-tests
 *   npm run select-tests -- --repo playwright.poc --files-file changed.txt --github-output --summary --list
 *
 * Flags:
 *   --repo <name>      repo whose map to use (default: this repo; see support/testSelection/maps)
 *   --files a,b,c      changed files (or --files-file <path>, or newline-separated stdin)
 *   --list             also list the individual tests the selection runs (uses `playwright --list`)
 *   --summary          append a markdown report to $GITHUB_STEP_SUMMARY (stdout when unset)
 *   --github-output    write mode/tags/grep/command to $GITHUB_OUTPUT
 */
import { appendFileSync, readFileSync } from 'node:fs';

import {
  type Decision,
  ensureTagsCovered,
  listSelectedTests,
  playwrightCommand,
  selectTests,
} from '../support/testSelection';
import { selfMap } from '../support/testSelection/maps/self';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function readStdin(): Promise<string> {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

const repo = arg('repo') ?? selfMap.repo;

function describeRun(decision: Decision): string {
  if (decision.mode === 'subset') return playwrightCommand(decision);
  if (decision.mode === 'full') return 'npm test (full suite)';
  return 'nothing — no E2E-relevant files changed';
}

function markdownSummary(decision: Decision, files: string[], tests: string[] | null): string {
  const lines: string[] = [];
  lines.push(`## Test selection (${repo})`);
  lines.push('');
  lines.push(`**Decision:** \`${decision.mode}\``);
  if (decision.areas.length) lines.push(`**Areas:** ${decision.areas.join(', ')}`);
  if (decision.tags.length) lines.push(`**Tags:** ${decision.tags.map(t => `\`${t}\``).join(' ')}`);
  lines.push(`**Run:** \`${describeRun(decision)}\``);
  lines.push('');
  lines.push(`<details><summary>${files.length} changed file(s)</summary>`);
  lines.push('');
  for (const reason of decision.reasons) lines.push(`- ${reason}`);
  lines.push('');
  lines.push('</details>');
  if (tests) {
    lines.push('');
    lines.push(`<details><summary>${tests.length} test(s) selected</summary>`);
    lines.push('');
    for (const t of tests) lines.push(`- ${t}`);
    lines.push('');
    lines.push('</details>');
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  let files: string[] = [];
  const filesArg = arg('files');
  const filesFile = arg('files-file');
  if (filesArg) files = filesArg.split(/[,\n]/);
  else if (filesFile) files = readFileSync(filesFile, 'utf8').split('\n');
  else if (!process.stdin.isTTY) files = (await readStdin()).split('\n');
  files = files.map(f => f.trim()).filter(Boolean);

  const decision = ensureTagsCovered(selectTests(repo, files));

  console.log(`Repo:     ${repo}`);
  console.log(`Files:    ${files.length}`);
  for (const reason of decision.reasons) console.log(`  ${reason}`);
  console.log(`\nDecision: ${decision.mode}`);
  if (decision.areas.length) console.log(`Areas:    ${decision.areas.join(', ')}`);
  if (decision.tags.length) console.log(`Tags:     ${decision.tags.join(' ')}`);
  console.log(`Run: ${describeRun(decision)}`);

  let tests: string[] | null = null;
  if (flag('list') && decision.mode === 'subset') {
    tests = listSelectedTests(decision);
    console.log(`\n${tests.length} test(s) selected:`);
    for (const t of tests) console.log(`  ${t}`);
  }

  if (flag('summary')) {
    const md = markdownSummary(decision, files, tests);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
    else console.log(`\n${md}`);
  }

  if (flag('github-output') && process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `mode=${decision.mode}`,
        `tags=${decision.tags.join(' ')}`,
        `grep=${decision.grep}`,
        `command=${decision.mode === 'subset' ? playwrightCommand(decision) : ''}`,
        '',
      ].join('\n'),
    );
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
