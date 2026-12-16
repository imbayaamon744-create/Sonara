import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

/** Short-lived state kept in a signed, httpOnly cookie during the redirect round-trip. */
export interface OAuthState {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

/** Only same-app relative paths are allowed as post-login destinations (no open redirects). */
export function safeNextPath(next: unknown): string {
  if (
    typeof next !== 'string' ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001f\u007f]/.test(next)
  )
    return '/';
  return next.slice(0, 512);
}

@Injectable()
export class GoogleOAuthService {
  private jwks: JWTVerifyGetKey | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled(): boolean {
    return !!(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET);
  }

  private get redirectUri(): string {
    return this.env.GOOGLE_CALLBACK_URL ?? `${this.env.API_PUBLIC_URL}/api/auth/google/callback`;
  }

  /** Builds the consent URL (Authorization Code + PKCE S256 + nonce). */
  start(next: unknown): { url: string; state: OAuthState } {
    const state: OAuthState = {
      state: randomBytes(16).toString('base64url'),
      nonce: randomBytes(16).toString('base64url'),
      verifier: randomBytes(32).toString('base64url'),
      next: safeNextPath(next),
    };
    const challenge = createHash('sha256').update(state.verifier).digest('base64url');
    const q = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID ?? '',
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: state.state,
      nonce: state.nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return { url: `${AUTH_URL}?${q.toString()}`, state };
  }

  /** Exchanges the code and verifies the ID token signature, issuer, audience, expiry and nonce. */
  async finish(
    code: string,
    returnedState: string,
    saved: OAuthState,
    fetchImpl: typeof fetch = fetch,
  ): Promise<GoogleProfile> {
    if (!returnedState || returnedState !== saved.state)
      throw new BadRequestException('OAuth state mismatch');
    const res = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.env.GOOGLE_CLIENT_ID ?? '',
        client_secret: this.env.GOOGLE_CLIENT_SECRET ?? '',
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: saved.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new BadRequestException('Google token exchange failed');
    const { id_token: idToken } = (await res.json()) as { id_token?: string };
    if (!idToken) throw new BadRequestException('Google did not return an ID token');

    this.jwks ??= createRemoteJWKSet(new URL(JWKS_URL));
    const { payload } = await jwtVerify(idToken, this.jwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: this.env.GOOGLE_CLIENT_ID,
    });
    if (payload.nonce !== saved.nonce) throw new BadRequestException('OAuth nonce mismatch');
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw new BadRequestException('Google profile is missing required claims');
    }
    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name : null,
      picture: typeof payload.picture === 'string' ? payload.picture : null,
    };
  }
}
