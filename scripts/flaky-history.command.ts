#!/usr/bin/env node
/**
 * Adds this flakiness run to the history comment on its PR, creating the comment on the first run. Reads the outcome
 * scripts/flaky-run.command.ts recorded in flaky-result.json; without one, the row shows the job's status.
 *
 * Environment (set by .github/workflows/playwright_flaky.yml):
 *   GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA, EVENT_ACTION, RUN_URL, JOB_STATUS
 *
 * Flags:
 *   --dry-run   print the comment instead of posting it
 */
import { existsSync, readFileSync } from 'node:fs';

import {
  addHistoryRow,
  FLAKY_RESULT_FILE,
  type FlakyRunResult,
  HISTORY_MARKER,
  historyRow,
} from '../support/flakyRun/history';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const repository = required('GITHUB_REPOSITORY');
const api = `https://api.github.com/repos/${repository}`;
const headers = {
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${required('GH_TOKEN')}`,
  'X-GitHub-Api-Version': '2022-11-28',
};

async function github<T>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`${api}${path}`, { method, headers, body: body && JSON.stringify(body) });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

type Comment = { id: number; body: string; user: { type: string } };

async function findHistoryComment(prNumber: string): Promise<Comment | undefined> {
  for (let page = 1; ; page++) {
    const comments = await github<Comment[]>('GET', `/issues/${prNumber}/comments?per_page=100&page=${page}`);
    const history = comments.find(comment => comment.user.type === 'Bot' && comment.body.startsWith(HISTORY_MARKER));
    if (history || comments.length < 100) return history;
  }
}

async function main() {
  const prNumber = required('PR_NUMBER');
  const result: FlakyRunResult | undefined = existsSync(FLAKY_RESULT_FILE)
    ? JSON.parse(readFileSync(FLAKY_RESULT_FILE, 'utf8'))
    : undefined;
  const row = historyRow({
    finishedAt: new Date(),
    repository,
    sha: required('HEAD_SHA'),
    trigger: process.env.EVENT_ACTION ?? '',
    runUrl: required('RUN_URL'),
    jobStatus: process.env.JOB_STATUS ?? '',
    result,
  });

  const existing = await findHistoryComment(prNumber);
  const body = addHistoryRow(existing?.body, row);
  if (process.argv.includes('--dry-run')) {
    console.log(`Would ${existing ? `update comment ${existing.id}` : 'add a comment'}:\n\n${body}`);
    return;
  }
  if (existing) await github('PATCH', `/issues/comments/${existing.id}`, { body });
  else await github('POST', `/issues/${prNumber}/comments`, { body });
  console.log(`Recorded in the PR's flakiness history: ${row}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
