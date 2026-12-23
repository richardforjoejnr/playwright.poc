import type { RepoSelectionMap } from '../types';
import { selfMap } from './self';

/**
 * One map per repo whose changes can select tests: this repo's own, plus any app repo that calls this suite from its
 * pipeline (add a file next to self.ts and register it here).
 */
export const selectionMaps: Record<string, RepoSelectionMap> = {
  [selfMap.repo]: selfMap,
};
