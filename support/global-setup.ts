import type { FullConfig } from '@playwright/test';

import config from '../config';

/** Runs once before any test: says what the run targets, so a log or report always shows it. */
export default async function globalSetup(fullConfig: FullConfig): Promise<void> {
  // filteredProjects (1.64): only the projects this run selected, after --project and `default: false`.
  const projects = fullConfig.filteredProjects.map(project => project.name).join(', ');
  const shard = fullConfig.shard ? ` · shard ${fullConfig.shard.current}/${fullConfig.shard.total}` : '';
  console.info(`Environment: ${config.name} (${config.baseUrl}) · projects: ${projects}${shard}`);
  if (config.mailProvider) console.info(`Mail catcher: ${config.mailProvider} at ${config.mailApiUrl}`);
}
