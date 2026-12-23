type RuleBase = {
  name: string;
  paths: string[];
};

export type SelectionRule =
  | (RuleBase & {
      run: 'ignore';
    })
  | (RuleBase & {
      run: 'full';
    })
  | (RuleBase & {
      tags: string[];
    });

export type RepoSelectionMap = {
  repo: string;
  rules: SelectionRule[];
};

export type Decision = {
  mode: 'skip' | 'subset' | 'full';
  areas: string[];
  tags: string[];
  grep: string;
  reasons: string[];
};

export const MAX_SUBSET_AREAS = 5;
