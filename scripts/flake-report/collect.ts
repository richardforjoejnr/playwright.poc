import AdmZip from 'adm-zip';

import type { Source } from './sources';

export interface CtrfTest {
  name: string;
  status: string;
  suite?: string;
  filePath?: string;
  flaky?: boolean;
}

export interface CtrfReport {
  results: {
    tests: CtrfTest[];
    environment?: { extra?: { versions?: Record<string, string> } };
  };
}

export interface Job {
  run_attempt: number;
  name: string;
  conclusion: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface Artifact {
  id: number;
  created_at: string;
  expired: boolean;
  archive_download_url: string;
}

interface WorkflowRun {
  id: number;
  html_url: string;
  head_branch: string;
  event: string;
  actor: { login: string };
}

export interface Attempt {
  attempt: number;
  /** Conclusion of the Playwright job in this attempt */
  conclusion: string | null;
  /** Missing when the attempt uploaded no results */
  results: CtrfReport | null;
  /** The attempt uploaded results, but GitHub has deleted them */
  expired: boolean;
  /** The results could not be downloaded or read */
  unreadable: boolean;
}

export interface Run {
  source: Source;
  id: number;
  url: string;
  branch: string;
  event: string;
  dependabot: boolean;
  attempts: Attempt[];
}

const apiUrl = 'https://api.github.com';

/** The upload starts inside the job, but the job's completed_at can be recorded slightly before it */
const uploadGraceMs = 60_000;

/** The token's hourly limit can be shared with other workflows, so the report waits for a reset this close */
const maxRateLimitWaitMs = 15 * 60_000;

/**
 * How long GitHub asks to wait before the next call, or null if the response is not rate limited. GitHub answers
 * 403 or 429, with retry-after for its secondary limits or x-ratelimit-reset once the hourly limit is used up.
 */
export function rateLimitWaitMs(response: Response, now = Date.now()): number | null {
  if (response.status !== 403 && response.status !== 429) return null;
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter) return Number(retryAfter) * 1000;
  const reset = response.headers.get('x-ratelimit-reset');
  if (response.headers.get('x-ratelimit-remaining') === '0' && reset) {
    return Math.max(Number(reset) * 1000 - now, 0) + 1000;
  }
  return null;
}

/** Retries server errors, rate limiting and dropped connections, which GitHub and its blob storage both give at times */
async function fetchWithRetry(url: string, init: RequestInit = {}, attempt = 1): Promise<Response> {
  const retry = async () => {
    await new Promise(resolve => setTimeout(resolve, attempt * 5000));
    return fetchWithRetry(url, init, attempt + 1);
  };
  try {
    const response = await fetch(url, init);
    if ((response.status >= 500 || response.status === 429) && attempt < 3) return retry();
    return response;
  } catch (error) {
    if (attempt < 3) return retry();
    throw error;
  }
}

export class GitHub {
  calls = 0;
  rateLimitRemaining = '';

  private constructor(private token: string) {}

  static async create() {
    const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
    if (!token) throw new Error('Set GITHUB_TOKEN (or GH_TOKEN) to read workflow runs');
    return new GitHub(token);
  }

  private async fetch(url: string, init: RequestInit = {}): Promise<Response> {
    for (;;) {
      this.calls++;
      const response = await fetchWithRetry(url.startsWith('http') ? url : `${apiUrl}${url}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json', ...init.headers },
      });
      this.rateLimitRemaining = response.headers.get('x-ratelimit-remaining') ?? this.rateLimitRemaining;
      const wait = rateLimitWaitMs(response);
      if (wait === null) return response;
      if (wait > maxRateLimitWaitMs) {
        throw new Error(
          `GitHub rate limit used up after ${this.calls} calls; it resets in ${Math.ceil(wait / 60_000)} minutes`,
        );
      }
      await response.body?.cancel();
      console.error(`GitHub rate limit reached, waiting ${Math.ceil(wait / 1000)}s`);
      await new Promise(resolve => setTimeout(resolve, wait));
    }
  }

  async json<T>(path: string): Promise<T> {
    const response = await this.fetch(path);
    if (!response.ok) {
      throw new Error(`GET ${path}: ${response.status} ${await response.text()}`);
    }
    return response.json() as Promise<T>;
  }

  async paginate<T>(path: string, key: string): Promise<T[]> {
    const items: T[] = [];
    const separator = path.includes('?') ? '&' : '?';
    for (let page = 1; ; page++) {
      const body = await this.json<Record<string, T[]>>(`${path}${separator}per_page=100&page=${page}`);
      const pageItems = body[key] ?? [];
      items.push(...pageItems);
      if (pageItems.length < 100) return items;
    }
  }

  /** The archive URL redirects to blob storage, which must not receive the GitHub token */
  async download(url: string): Promise<Buffer> {
    const redirect = await this.fetch(url, { redirect: 'manual' });
    const location = redirect.headers.get('location');
    if (!location) {
      throw new Error(`GET ${url}: ${redirect.status}, no redirect`);
    }
    const response = await fetchWithRetry(location);
    if (!response.ok) {
      throw new Error(`Download of ${url} failed: ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }
}

/**
 * Re-running only the failed jobs lists every job again under the new attempt, with the earlier attempt's times, so
 * a job that started at the same moment as one before it did not run again.
 */
export function attemptsRun(jobs: Job[]): Job[] {
  const seen = new Set<string>();
  return [...jobs]
    .sort((a, b) => a.run_attempt - b.run_attempt)
    .filter(job => {
      if (seen.has(job.started_at)) return false;
      seen.add(job.started_at);
      return true;
    });
}

/**
 * A re-run keeps the earlier attempts' artifacts under the same name, and an artifact does not record its attempt,
 * so each one is matched to the job that was running when it was created.
 */
export function artifactsByAttempt(jobs: Job[], artifacts: Artifact[]): Map<number, Artifact> {
  const byAttempt = new Map<number, Artifact>();
  for (const artifact of artifacts) {
    const created = Date.parse(artifact.created_at);
    const job = jobs.find(
      ({ started_at, completed_at }) =>
        Date.parse(started_at) <= created &&
        created <= (completed_at ? Date.parse(completed_at) : Number.POSITIVE_INFINITY) + uploadGraceMs,
    );
    if (job) byAttempt.set(job.run_attempt, artifact);
  }
  return byAttempt;
}

function readResults(zip: Buffer): CtrfReport {
  const entry = new AdmZip(zip).getEntries().find(({ entryName }) => entryName.endsWith('.json'));
  if (!entry) {
    throw new Error('The playwright-results artifact has no JSON file');
  }
  return JSON.parse(entry.getData().toString('utf8'));
}

async function collectRun(github: GitHub, source: Source, run: WorkflowRun): Promise<Run> {
  const runPath = `/repos/${source.repo}/actions/runs/${run.id}`;
  const jobs = attemptsRun(
    (await github.paginate<Job>(`${runPath}/jobs?filter=all`, 'jobs')).filter(job => source.job.test(job.name)),
  );
  // A cancelled attempt can have uploaded the results of the tests it finished, but the report does not count it
  const ran = jobs.filter(job => ['success', 'failure'].includes(job.conclusion ?? ''));
  const artifacts = ran.length
    ? artifactsByAttempt(
        ran,
        await github.paginate<Artifact>(`${runPath}/artifacts?name=playwright-results`, 'artifacts'),
      )
    : new Map<number, Artifact>();

  const attempts = await Promise.all(
    jobs.map(async (job): Promise<Attempt> => {
      const artifact = artifacts.get(job.run_attempt);
      const attempt: Attempt = {
        attempt: job.run_attempt,
        conclusion: job.conclusion,
        results: null,
        expired: Boolean(artifact?.expired),
        unreadable: false,
      };
      if (!artifact || artifact.expired) return attempt;
      // One unreadable artifact would otherwise lose the whole week's report
      try {
        return { ...attempt, results: readResults(await github.download(artifact.archive_download_url)) };
      } catch (error) {
        console.error(`${run.html_url}/attempts/${job.run_attempt}: results unreadable: ${(error as Error).message}`);
        return { ...attempt, unreadable: true };
      }
    }),
  );

  return {
    source,
    id: run.id,
    url: run.html_url,
    branch: run.head_branch,
    event: run.event,
    dependabot: run.actor.login === 'dependabot[bot]',
    attempts,
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Runs of each source created in [from, to) */
export async function collect(github: GitHub, sources: Source[], from: Date, to: Date): Promise<Run[]> {
  const created = `${from.toISOString()}..${new Date(to.getTime() - 1000).toISOString()}`;
  const runs: Run[] = [];
  for (const source of sources) {
    const workflowRuns = await github.paginate<WorkflowRun>(
      `/repos/${source.repo}/actions/workflows/${source.workflow}/runs?status=completed&created=${created}`,
      'workflow_runs',
    );
    runs.push(...(await mapLimit(workflowRuns, 8, run => collectRun(github, source, run))));
    console.error(`${source.label}: ${workflowRuns.length} runs (${github.calls} API calls so far)`);
  }
  return runs;
}
