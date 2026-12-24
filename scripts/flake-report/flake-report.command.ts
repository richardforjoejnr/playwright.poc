#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { aggregate } from './aggregate';
import { collect, GitHub } from './collect';
import { History, type WeekReport } from './history';
import { markdown, slackPayload } from './render';
import { resolveSources, type Scope } from './sources';

const usage = `Usage: npm run flake-report -- [options]

  --week <YYYY-MM-DD>   Monday of the week to report (default: last week)
  --weeks-back <n>      Report n weeks, ending with --week (default: 1)
  --until <ISO date>    Only count runs created before this time
  --history <dir>       Checkout of the flake-history branch to read earlier weeks from and write to
  --summary <file>      Append the Markdown report here instead of printing it
  --slack <file>        Write a Slack message payload for the last week here (for an incoming webhook)`;

const dayMs = 24 * 60 * 60 * 1000;

/**
 * The playwright-results artifact is kept for 30 days. GitHub then deletes the artifact without marking it expired,
 * so an older week would count its failed runs as failures outside the tests.
 */
const artifactRetentionMs = 30 * dayMs;

/** The Monday of the last complete week, in UTC */
function lastWeek(now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  return new Date(today - (sinceMonday + 7) * dayMs);
}

function parseWeek(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getUTCDay() !== 1) {
    throw new Error(`--week must be a Monday as YYYY-MM-DD, got ${value}\n\n${usage}`);
  }
  return date;
}

async function main() {
  const { values } = parseArgs({
    options: {
      week: { type: 'string' },
      'weeks-back': { type: 'string', default: '1' },
      until: { type: 'string' },
      history: { type: 'string' },
      summary: { type: 'string' },
      slack: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }

  const lastMonday = values.week ? parseWeek(values.week) : lastWeek();
  const weeksBack = Number(values['weeks-back']);
  if (!Number.isInteger(weeksBack) || weeksBack < 1) {
    throw new Error(`--weeks-back must be a whole number of 1 or more, got ${values['weeks-back']}\n\n${usage}`);
  }
  const firstMonday = new Date(lastMonday.getTime() - (weeksBack - 1) * 7 * dayMs);
  if (firstMonday.getTime() < Date.now() - artifactRetentionMs) {
    throw new Error(
      `The week of ${firstMonday.toISOString().slice(0, 10)} started more than 30 days ago, so some of its results are deleted`,
    );
  }
  const until = values.until ? new Date(values.until) : null;
  const sources = resolveSources();
  const github = await GitHub.create();
  const history = new History(values.history);
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  const reportUrl = GITHUB_RUN_ID && `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;

  const trendsFor = (week: string) => ({
    callers: history.trend(week, 'callers'),
    suite: history.trend(week, 'suite'),
  });
  let latest: { report: WeekReport; trends: ReturnType<typeof trendsFor> } | undefined;

  for (let back = weeksBack - 1; back >= 0; back--) {
    const from = new Date(lastMonday.getTime() - back * 7 * dayMs);
    const weekEnd = new Date(from.getTime() + 7 * dayMs);
    const to = until && until < weekEnd ? until : weekEnd;
    const week = from.toISOString().slice(0, 10);
    console.error(`Week of ${week}: runs created from ${from.toISOString()} to ${to.toISOString()}`);

    const runs = await collect(github, sources, from, to);
    const scopes = Object.fromEntries(
      (['callers', 'suite'] as Scope[]).map(scope => [
        scope,
        aggregate(runs, scope, history.earlierFlakes(week, scope)),
      ]),
    ) as WeekReport['scopes'];
    const report: WeekReport = {
      week,
      from: from.toISOString(),
      to: to.toISOString(),
      generatedAt: new Date().toISOString(),
      scopes,
    };
    history.add(report);

    latest = { report, trends: trendsFor(week) };
    const text = `${markdown(report, latest.trends)}\n`;
    if (values.summary) appendFileSync(values.summary, text);
    else console.log(text);
  }

  if (values.slack && latest) {
    const channel = process.env.SLACK_CHANNEL_ID;
    writeFileSync(values.slack, JSON.stringify(slackPayload(latest.report, latest.trends, channel, reportUrl)));
  }
  console.error(`${github.calls} GitHub API calls, ${github.rateLimitRemaining} left this hour`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
