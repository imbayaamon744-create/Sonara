import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Signed double-submit CSRF tokens: `<random>.<hmac(random)>`.
 * The token lives in an httpOnly cookie AND is returned to the SPA, which echoes it in the
 * X-CSRF-Token header. A cross-site attacker can make the browser send the cookie, but can
 * neither read the token nor forge a valid signature.
 */
export function issueCsrfToken(secret: string): string {
  const nonce = randomBytes(18).toString('base64url');
  return `${nonce}.${sign(nonce, secret)}`;
}

export function verifyCsrfToken(
  secret: string,
  header: string | undefined,
  cookie: string | undefined,
): boolean {
  if (!header || !cookie) return false;
  if (!safeEqual(header, cookie)) return false;
  const [nonce, sig] = header.split('.');
  if (!nonce || !sig) return false;
  return safeEqual(sig, sign(nonce, secret));
}

function sign(nonce: string, secret: string): string {
  return createHmac('sha256', secret).update(`csrf:${nonce}`).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
