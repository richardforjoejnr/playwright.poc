/**
 * A small client for the parts of Visual Regression Tracker's REST API the agent doesn't cover: reading a build's
 * results and approving them, used by `npm run vrt -- status|approve` and the visual-regression workflow.
 */

export type VrtStatus = 'new' | 'ok' | 'unresolved' | 'approved' | 'autoApproved' | 'failed';

export interface VrtTestRun {
  id: string;
  name: string;
  status: VrtStatus;
  diffPercent?: number | null;
  browser?: string | null;
  viewport?: string | null;
  /** File names on the server: the new screenshot, the approved baseline, and the highlighted difference */
  imageName?: string | null;
  baselineName?: string | null;
  diffName?: string | null;
}

export interface VrtBuild {
  id: string;
  projectId: string;
  ciBuildId?: string | null;
  branchName: string | null;
  number: number | null;
  isRunning: boolean | null;
  unresolvedCount: number;
  passedCount: number;
  failedCount: number;
}

export interface BuildSummary {
  total: number;
  byStatus: Partial<Record<VrtStatus, number>>;
  /** Waiting for a reviewer: new baselines and unresolved differences */
  needsReview: VrtTestRun[];
}

/** Counts a build's results by status, and lists the ones a reviewer still has to decide. */
export function summarize(runs: VrtTestRun[]): BuildSummary {
  const byStatus: Partial<Record<VrtStatus, number>> = {};
  for (const run of runs) byStatus[run.status] = (byStatus[run.status] ?? 0) + 1;
  return {
    total: runs.length,
    byStatus,
    needsReview: runs.filter(run => run.status === 'new' || run.status === 'unresolved'),
  };
}

/** Markdown for a CI run summary. */
export function summaryMarkdown(summary: BuildSummary, buildUrl: string): string {
  const order: VrtStatus[] = ['ok', 'autoApproved', 'approved', 'new', 'unresolved', 'failed'];
  const counts = order
    .filter(status => summary.byStatus[status])
    .map(status => `${status}: ${summary.byStatus[status]}`);
  const lines = [
    `### Visual Regression Tracker`,
    '',
    `[Build](${buildUrl}): ${summary.total} screenshots (${counts.join(', ') || 'none'})`,
  ];
  if (summary.needsReview.length) {
    lines.push('', '| Needs review | Status | Diff |', '|---|---|---|');
    for (const run of summary.needsReview) {
      const diff = typeof run.diffPercent === 'number' ? `${run.diffPercent.toFixed(2)}%` : '';
      lines.push(`| ${run.name.replace(/\|/g, '\\|')} | ${run.status} | ${diff} |`);
    }
  }
  return lines.join('\n');
}

type Fetch = typeof fetch;

export class VrtApi {
  private token: string | undefined;

  constructor(
    private readonly apiUrl: string,
    private readonly credentials: { email: string; password: string },
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private async request<T>(method: string, route: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    const response = await this.fetchImpl(`${this.apiUrl}${route}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `VRT ${method} ${route} failed: ${response.status} ${response.statusText} ${text.slice(0, 200)}`.trim(),
      );
    }
    return (await response.json()) as T;
  }

  /** Logs in as a reviewer; reading test runs and approving need a user's token, not the API key. */
  async login(): Promise<void> {
    const { token } = await this.request<{ token: string | null }>('POST', '/users/login', this.credentials);
    if (!token) throw new Error('VRT login returned no token');
    this.token = token;
  }

  build(id: string): Promise<VrtBuild> {
    return this.request('GET', `/builds/${encodeURIComponent(id)}`);
  }

  testRuns(buildId: string): Promise<VrtTestRun[]> {
    return this.request('GET', `/test-runs?buildId=${encodeURIComponent(buildId)}`);
  }

  /** An image the server stores (screenshot, baseline or diff), or undefined when it can't be fetched. */
  async image(fileName: string): Promise<Buffer | undefined> {
    const response = await this.fetchImpl(`${this.apiUrl}/images/${encodeURIComponent(fileName)}`, {
      redirect: 'follow',
    });
    if (!response.ok) return undefined;
    return Buffer.from(await response.arrayBuffer());
  }

  /** Accepts the given results as the new baselines. */
  async approve(ids: string[]): Promise<void> {
    if (ids.length) await this.request('POST', '/test-runs/approve?merge=false', ids);
  }

  /** The build's page in the review UI. */
  static buildUrl(uiUrl: string, build: Pick<VrtBuild, 'id' | 'projectId'>): string {
    return `${uiUrl.replace(/\/+$/, '')}/${build.projectId}?buildId=${build.id}`;
  }
}
