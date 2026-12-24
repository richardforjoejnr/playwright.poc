import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The shape of a file written by `context.storageState()`. */
export interface StorageState {
  cookies: { name: string; value: string; expires: number }[];
  origins: { origin: string; localStorage: { name: string; value: string }[] }[];
}

/** Sessions this close to expiring are treated as expired, so none runs out part-way through a test. */
export const EXPIRY_SKEW_MS = 5 * 60 * 1000;

export const AUTH_DIR = path.resolve(__dirname, '..', '..', '.auth');

export const storageStatePath = (role: string) => path.join(AUTH_DIR, `${role}.json`);

const JWT = /^eyJ[\w-]*\.[\w-]+\.[\w-]*$/;

/** The `exp` of a JWT in ms, or undefined if `token` is not a JWT or has no expiry. */
export function jwtExpiry(token: string): number | undefined {
  if (!JWT.test(token)) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

export function isJwtExpired(token: string, now = Date.now(), skewMs = EXPIRY_SKEW_MS): boolean {
  const expiry = jwtExpiry(token);
  return expiry === undefined || now >= expiry - skewMs;
}

/**
 * Whether a saved session can be reused: it holds a session cookie (`sessionCookie`, else any cookie) or a JWT, and
 * nothing it relies on expires within the skew. Session cookies (`expires: -1`) count as fresh.
 */
export function isStorageStateFresh(
  state: StorageState,
  {
    now = Date.now(),
    skewMs = EXPIRY_SKEW_MS,
    sessionCookie,
  }: { now?: number; skewMs?: number; sessionCookie?: string } = {},
): boolean {
  const cookies = sessionCookie ? state.cookies.filter(c => c.name === sessionCookie) : state.cookies;
  const jwts = state.origins.flatMap(o => o.localStorage.map(item => item.value)).filter(value => JWT.test(value));
  if (!cookies.length && !jwts.length) return false;
  const cookiesFresh = cookies.every(c => c.expires === -1 || c.expires * 1000 > now + skewMs);
  const jwtsFresh = jwts.every(token => !isJwtExpired(token, now, skewMs));
  return cookiesFresh && jwtsFresh;
}

/** Reads a saved session, or undefined when there is none or it can't be parsed. */
export function readStorageState(file: string): StorageState | undefined {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as StorageState;
  } catch {
    return undefined;
  }
}
