import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { isJwtExpired, isStorageStateFresh, jwtExpiry, readStorageState, type StorageState } from './session';

const jwt = (payload: object) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2ln`;

const now = Date.parse('2026-01-01T12:00:00Z');
const inMinutes = (minutes: number) => (now + minutes * 60_000) / 1000;

const state = (overrides: Partial<StorageState> = {}): StorageState => ({ cookies: [], origins: [], ...overrides });

describe('jwtExpiry', () => {
  it('reads exp in milliseconds', () => {
    expect(jwtExpiry(jwt({ exp: 1_700_000_000 }))).toBe(1_700_000_000_000);
  });

  it('is undefined for non-JWTs, unreadable payloads and tokens without exp', () => {
    expect(jwtExpiry('not-a-token')).toBeUndefined();
    expect(jwtExpiry('eyJ.bm90LWpzb24.sig')).toBeUndefined();
    expect(jwtExpiry(jwt({ sub: '1' }))).toBeUndefined();
    expect(jwtExpiry(jwt({ exp: '1700000000' }))).toBeUndefined();
  });
});

describe('isJwtExpired', () => {
  it('counts a token as expired within the skew of its expiry', () => {
    expect(isJwtExpired(jwt({ exp: inMinutes(10) }), now)).toBe(false);
    expect(isJwtExpired(jwt({ exp: inMinutes(4) }), now)).toBe(true);
    expect(isJwtExpired(jwt({ exp: inMinutes(5) }), now)).toBe(true);
    expect(isJwtExpired(jwt({ exp: inMinutes(4) }), now, 0)).toBe(false);
  });

  it('counts a token it cannot read as expired', () => {
    expect(isJwtExpired('garbage', now)).toBe(true);
  });
});

describe('isStorageStateFresh', () => {
  it('needs a cookie or a JWT to reuse', () => {
    expect(isStorageStateFresh(state(), { now })).toBe(false);
    expect(
      isStorageStateFresh(state({ origins: [{ origin: 'o', localStorage: [{ name: 'k', value: 'v' }] }] }), { now }),
    ).toBe(false);
  });

  it('checks the named session cookie only', () => {
    const cookies = [
      { name: 'session', value: 's', expires: inMinutes(30) },
      { name: 'tracking', value: 't', expires: inMinutes(1) },
    ];
    expect(isStorageStateFresh(state({ cookies }), { now, sessionCookie: 'session' })).toBe(true);
    expect(isStorageStateFresh(state({ cookies }), { now })).toBe(false);
    expect(isStorageStateFresh(state({ cookies }), { now, sessionCookie: 'missing' })).toBe(false);
  });

  it('treats browser-session cookies as fresh', () => {
    expect(isStorageStateFresh(state({ cookies: [{ name: 'c', value: 'v', expires: -1 }] }), { now })).toBe(true);
  });

  it('checks every JWT in localStorage', () => {
    const origins = (exp: number) => [
      {
        origin: 'o',
        localStorage: [
          { name: 'token', value: jwt({ exp }) },
          { name: 'theme', value: 'dark' },
        ],
      },
    ];
    expect(isStorageStateFresh(state({ origins: origins(inMinutes(60)) }), { now })).toBe(true);
    expect(isStorageStateFresh(state({ origins: origins(inMinutes(1)) }), { now })).toBe(false);
    expect(isStorageStateFresh(state({ origins: origins(inMinutes(1)) }), { now, skewMs: 0 })).toBe(true);
  });
});

describe('readStorageState', () => {
  it('reads a saved file, and is undefined for a missing or broken one', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'auth-'));
    try {
      const good = path.join(dir, 'good.json');
      const bad = path.join(dir, 'bad.json');
      writeFileSync(good, JSON.stringify(state()));
      writeFileSync(bad, '{');
      expect(readStorageState(good)).toEqual(state());
      expect(readStorageState(bad)).toBeUndefined();
      expect(readStorageState(path.join(dir, 'none.json'))).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
