/** A job that failed outside the step running its tests, and the cause its log names, if a known one. */
export type InfraProblem = { job: string; step: string; cause?: string };

export type RunJob = { name: string; conclusion: string | null; steps?: { name: string; conclusion: string | null }[] };

/** Steps whose failure means tests failed, not the infrastructure. */
export const TEST_STEPS = /^Run Playwright tests$/i;

// Most specific first: a job's log can match several
const KNOWN_CAUSES: [RegExp, (match: RegExpMatchArray) => string][] = [
  [/container (\S+) is unhealthy/, m => `${m[1]} was unhealthy, so the services under test could not start`],
  [/dependency failed to start: (.+)$/, m => `a service dependency failed to start: ${m[1]}`],
  [/Get "https:\/\/([^/"]+)\/v2\/": context deadline exceeded/, m => `logging in to the ${m[1]} registry timed out`],
  [/manifest unknown|manifest for \S+ not found/, () => 'a pinned image does not exist in the registry'],
  [/Failed to (?:download|install) (?:browsers?|\S+ v\d+)/i, () => 'installing the Playwright browsers failed'],
  [/npm (?:ERR!|error) code (E[A-Z\d]+)/, m => `npm install was refused (${m[1]})`],
  [/No space left on device/, () => 'the runner ran out of disk space'],
  [/has exceeded the maximum execution time/, () => 'the job hit its time limit'],
];

/** The run's jobs that failed before or after their tests ran. `logs` maps a job name to its log. */
export function findInfraProblems(jobs: RunJob[], logs: Record<string, string> = {}): InfraProblem[] {
  return jobs.flatMap(job => {
    if (job.conclusion !== 'failure') return [];
    const step = job.steps?.find(candidate => candidate.conclusion === 'failure');
    if (!step || TEST_STEPS.test(step.name)) return [];
    const cause = causeIn(logs[job.name] ?? '');
    return [{ job: job.name, step: step.name, ...(cause ? { cause } : {}) }];
  });
}

function causeIn(log: string): string | undefined {
  const lines = log.split('\n');
  for (const [pattern, describe] of KNOWN_CAUSES) {
    for (const line of lines) {
      const match = line.match(pattern);
      if (match) return describe(match);
    }
  }
  return undefined;
}

export const describeInfraProblem = ({ job, step, cause }: InfraProblem) =>
  `${job} failed at "${step}"${cause ? `: ${cause}` : ''}.`;
