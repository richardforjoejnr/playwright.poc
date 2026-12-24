import type { BrowserContext, Page } from '@playwright/test';

export type FeatureFlags = Record<string, boolean | string | number>;

export interface FeatureFlagTarget {
  /**
   * A global the app reads its config from, e.g. `__APP_CONFIG__`. The override is merged into `<windowKey>.flags`
   * whenever the app assigns the global, so the app's own config can't overwrite it.
   */
  windowKey?: string;
  /** A localStorage key the app reads flags from as JSON; the override is merged into what is there. */
  localStorageKey?: string;
}

/**
 * Overrides feature flags before any page script runs, so a test can exercise either side of a flag without changing
 * the environment. Call before navigating.
 *
 * @example await setFeatureFlags(page, { newCheckout: true }, { windowKey: '__APP_CONFIG__' });
 */
export async function setFeatureFlags(
  target: Page | BrowserContext,
  flags: FeatureFlags,
  { windowKey, localStorageKey }: FeatureFlagTarget,
): Promise<void> {
  if (!windowKey && !localStorageKey) throw new Error('setFeatureFlags needs a windowKey or a localStorageKey');
  await target.addInitScript(
    ({ flags, windowKey, localStorageKey }) => {
      if (windowKey) {
        const w = window as unknown as Record<string, unknown>;
        const merge = (config: unknown) => {
          const current = (config ?? {}) as { flags?: Record<string, unknown> };
          return { ...current, flags: { ...(current.flags ?? {}), ...flags } };
        };
        let config = merge(w[windowKey]);
        Object.defineProperty(window, windowKey, {
          get: () => config,
          set: value => {
            config = merge(value);
          },
          configurable: true,
          enumerable: true,
        });
      }
      if (localStorageKey) {
        try {
          const existing = JSON.parse(window.localStorage.getItem(localStorageKey) ?? '{}');
          window.localStorage.setItem(localStorageKey, JSON.stringify({ ...existing, ...flags }));
        } catch {
          // No storage on this origin (e.g. about:blank)
        }
      }
    },
    { flags, windowKey, localStorageKey },
  );
}
