#!/usr/bin/env node
/**
 * Posts a one-message summary of a Playwright run to Slack through an incoming webhook.
 *
 * Environment: SLACK_WEBHOOK_URL (a repository secret; without it the script only prints the payload), RUN_NAME,
 * RESULT (success | failure | cancelled), RUN_URL, REPORT_URL (optional), RESULTS_PATH (comma-separated CTRF files,
 * default ctrf/results.json).
 */
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FALLBACK = '_Test summary unavailable._';

export function resolveFiles(explicit) {
  const candidates = explicit
    ? explicit
        .split(',')
        .map(f => f.trim())
        .filter(Boolean)
    : ['ctrf/results.json', 'results.json'];
  return candidates.filter(f => existsSync(f));
}

export function formatDuration(totalMs) {
  const totalSeconds = Math.round(Math.max(0, totalMs) / 1000);
  return `${Math.floor(totalSeconds / 60)}m ${totalSeconds % 60}s`;
}

function readCtrfSummary(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    const summary = data?.results?.summary ?? {};
    const tests = Array.isArray(data?.results?.tests) ? data.results.tests : [];
    return { ...summary, flaky: summary.flaky ?? tests.filter(test => test?.flaky === true).length };
  } catch {
    return undefined;
  }
}

export function buildSummary(files) {
  const summaries = (files ?? []).map(readCtrfSummary).filter(Boolean);
  if (!summaries.length) return FALLBACK;
  const total = key => summaries.reduce((sum, s) => sum + (s[key] ?? 0), 0);
  const duration = formatDuration(summaries.reduce((sum, s) => sum + Math.max(0, (s.stop ?? 0) - (s.start ?? 0)), 0));
  return `*Test results:*  ✅ ${total('passed')} passed  ·  ❌ ${total('failed')} failed  ·  ⏭️ ${total('skipped')} skipped  ·  ⚡ ${total('flaky')} flaky  ·  🧪 ${total('tests')} tests  ·  ⏱ ${duration}`;
}

export function buildTitle(runName, result) {
  if (result === 'success') return `✅ *${runName} passed*`;
  if (result === 'failure') return `❌ *${runName} failed*`;
  return `⚠️ *${runName}: ${result || 'unknown'}*`;
}

export function buildPayload(env) {
  const title = buildTitle(env.RUN_NAME || 'Playwright tests', env.RESULT || '');
  const links = [env.RUN_URL && `<${env.RUN_URL}|View run>`, env.REPORT_URL && `<${env.REPORT_URL}|View report>`]
    .filter(Boolean)
    .join(' | ');
  return {
    text: title,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: title } },
      { type: 'section', text: { type: 'mrkdwn', text: buildSummary(resolveFiles(env.RESULTS_PATH)) } },
      ...(links ? [{ type: 'section', text: { type: 'mrkdwn', text: links } }] : []),
    ],
  };
}

async function main() {
  const payload = buildPayload(process.env);
  const webhook = process.env.SLACK_WEBHOOK_URL;
  if (!webhook) {
    console.log('SLACK_WEBHOOK_URL is not set; payload only:');
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const response = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Slack answered ${response.status}`);
  console.log('Posted the summary to Slack');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
