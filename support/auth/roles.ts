/**
 * The accounts tests sign in as, one saved session per role. The SauceDemo accounts are public demo users; for a
 * real app, read every username and password from the environment.
 */
export interface RoleCredentials {
  username: string;
  password: string;
}

const password = () => process.env.TEST_PASSWORD || 'secret_sauce';

export const ROLES = {
  standard: () => ({ username: process.env.TEST_USERNAME || 'standard_user', password: password() }),
  problem: () => ({ username: 'problem_user', password: password() }),
  visual: () => ({ username: 'visual_user', password: password() }),
} satisfies Record<string, () => RoleCredentials>;

export type Role = keyof typeof ROLES;

export const ALL_ROLES = Object.keys(ROLES) as Role[];

/** The cookie SauceDemo keeps its session in; used to decide whether a saved session is still good. */
export const SESSION_COOKIE = 'session-username';
