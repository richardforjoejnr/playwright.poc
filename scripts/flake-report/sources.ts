export type Scope = 'callers' | 'suite';

export interface Source {
  /** `callers`: app repos that run this suite from their own pipelines. `suite`: this repo's workflows. */
  scope: Scope;
  label: string;
  /** `owner/name` */
  repo: string;
  workflow: string;
  /** The job that runs Playwright and uploads `playwright-results` (for a sharded run, the merge job). */
  job: RegExp;
}

export const scopeTitles: Record<Scope, string> = {
  callers: 'Caller repos',
  suite: 'Test suite',
};

/** A source as FLAKE_REPORT_SOURCES lists it: JSON, with `job` as a regular expression string. */
type SourceJson = Omit<Source, 'job'> & { job: string };

/**
 * The workflows the report reads. FLAKE_REPORT_SOURCES (a JSON array) overrides the default, which is this repo's
 * PR/main workflow. playwright_flaky.yml is best left out: it repeats every test many times, so its runs would swamp
 * the figures.
 */
export function resolveSources(env: NodeJS.ProcessEnv = process.env): Source[] {
  if (env.FLAKE_REPORT_SOURCES?.trim()) {
    const parsed = JSON.parse(env.FLAKE_REPORT_SOURCES) as SourceJson[];
    if (!Array.isArray(parsed) || !parsed.length)
      throw new Error('FLAKE_REPORT_SOURCES must be a non-empty JSON array');
    return parsed.map(source => {
      if (!/^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/.test(source.repo))
        throw new Error(`Source repo must be owner/name, got ${source.repo}`);
      return { ...source, job: new RegExp(source.job) };
    });
  }
  const repo = env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('Set GITHUB_REPOSITORY (owner/name) or FLAKE_REPORT_SOURCES');
  return [{ scope: 'suite', label: 'PR and main', repo, workflow: 'playwright.yml', job: /^Merge reports$/ }];
}
