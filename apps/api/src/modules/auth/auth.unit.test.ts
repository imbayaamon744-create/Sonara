import { describe, expect, it } from 'vitest';
import type { Secrets } from '../../config/env.js';
import { issueCsrfToken, verifyCsrfToken } from './csrf.js';
import { safeNextPath } from './google.service.js';
import { PasswordService } from './password.service.js';
import { AccessTokenError, TokenService } from './token.service.js';

const secrets: Secrets = {
  jwtAccess: new TextEncoder().encode('a'.repeat(48)),
  refreshPepper: 'p'.repeat(48),
  cookie: 'c'.repeat(48),
  csrf: 's'.repeat(48),
};
const principal = { userId: 'u1', role: 'USER', plan: 'FREE', sessionFamily: 'fam1' } as const;

describe('PasswordService', () => {
  const pw = new PasswordService();
  it('hashes with argon2id and verifies', async () => {
    const hash = await pw.hash('Correct-Horse-9');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await pw.verify(hash, 'Correct-Horse-9')).toBe(true);
    expect(await pw.verify(hash, 'wrong-Horse-9')).toBe(false);
    expect(pw.needsRehash(hash)).toBe(false);
  });
  it('treats malformed hashes as a failed match, not a crash', async () => {
    expect(await pw.verify('not-a-hash', 'x')).toBe(false);
  });
});

describe('TokenService', () => {
  const tokens = new TokenService(secrets);
  it('round-trips an access token', async () => {
    const jwt = await tokens.signAccess(principal);
    await expect(tokens.verifyAccess(jwt)).resolves.toEqual(principal);
  });
  it('flags expired tokens distinctly from invalid ones', async () => {
    const jwt = await tokens.signAccess(principal, Date.now() - 60 * 60 * 1000);
    await expect(tokens.verifyAccess(jwt)).rejects.toMatchObject({ expired: true });
    await expect(tokens.verifyAccess(`${jwt}x`)).rejects.toMatchObject({ expired: false });
  });
  it('rejects tokens signed with another key', async () => {
    const other = new TokenService({
      ...secrets,
      jwtAccess: new TextEncoder().encode('z'.repeat(48)),
    });
    const jwt = await other.signAccess(principal);
    await expect(tokens.verifyAccess(jwt)).rejects.toBeInstanceOf(AccessTokenError);
  });
  it('issues unique high-entropy refresh tokens and hashes them deterministically', () => {
    const a = tokens.newRefreshToken();
    expect(a).not.toBe(tokens.newRefreshToken());
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(tokens.hashRefreshToken(a)).toBe(tokens.hashRefreshToken(a));
    expect(tokens.hashRefreshToken(a)).not.toContain(a);
  });
});

describe('CSRF tokens', () => {
  it('accepts a matching signed pair', () => {
    const t = issueCsrfToken(secrets.csrf);
    expect(verifyCsrfToken(secrets.csrf, t, t)).toBe(true);
  });
  it('rejects missing, mismatched or forged tokens', () => {
    const t = issueCsrfToken(secrets.csrf);
    expect(verifyCsrfToken(secrets.csrf, undefined, t)).toBe(false);
    expect(verifyCsrfToken(secrets.csrf, t, undefined)).toBe(false);
    expect(verifyCsrfToken(secrets.csrf, t, issueCsrfToken(secrets.csrf))).toBe(false);
    const forged = `${t.split('.')[0]}.AAAA`;
    expect(verifyCsrfToken(secrets.csrf, forged, forged)).toBe(false);
    const foreign = issueCsrfToken('other-secret');
    expect(verifyCsrfToken(secrets.csrf, foreign, foreign)).toBe(false);
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/library', '/library'],
    ['/search?q=a', '/search?q=a'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
    ['/\t/evil.com', '/'],
    ['https://evil.com', '/'],
    ['javascript:alert(1)', '/'],
    [undefined, '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});
