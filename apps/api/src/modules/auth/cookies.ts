import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';
import type { Env } from '../../config/env.js';
import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  CSRF_COOKIE,
  REFRESH_COOKIE,
  REFRESH_TTL_SECONDS,
} from './auth.types.js';

/** Secure everywhere except plain-http localhost development. */
export const cookieSecure = (env: Env): boolean =>
  env.NODE_ENV === 'production' || env.API_PUBLIC_URL.startsWith('https://');

const base = (env: Env): CookieSerializeOptions => ({
  httpOnly: true,
  secure: cookieSecure(env),
  sameSite: 'lax',
  domain: env.COOKIE_DOMAIN,
});

/** Refresh cookie is scoped to /api/auth so it's never sent with ordinary API calls. */
export const REFRESH_PATH = '/api/auth';

export function setAuthCookies(
  reply: FastifyReply,
  env: Env,
  accessToken: string,
  refreshToken: string,
): void {
  void reply.setCookie(ACCESS_COOKIE, accessToken, {
    ...base(env),
    path: '/',
    maxAge: ACCESS_TTL_SECONDS,
  });
  void reply.setCookie(REFRESH_COOKIE, refreshToken, {
    ...base(env),
    path: REFRESH_PATH,
    maxAge: REFRESH_TTL_SECONDS,
  });
}

export function clearAuthCookies(reply: FastifyReply, env: Env): void {
  void reply.clearCookie(ACCESS_COOKIE, { ...base(env), path: '/' });
  void reply.clearCookie(REFRESH_COOKIE, { ...base(env), path: REFRESH_PATH });
}

export function setCsrfCookie(reply: FastifyReply, env: Env, token: string): void {
  void reply.setCookie(CSRF_COOKIE, token, {
    ...base(env),
    path: '/',
    maxAge: REFRESH_TTL_SECONDS,
  });
}
