import type { PlanTier, Role } from '../../generated/prisma/enums.js';

/** Identity attached to authenticated requests (from the access token). */
export interface AuthPrincipal {
  userId: string;
  role: Role;
  plan: PlanTier;
  /** Session family id — lets "log out" target this device's refresh chain. */
  sessionFamily: string;
}

export interface RequestMeta {
  userAgent?: string;
  ip?: string;
}

export const ACCESS_COOKIE = 'sonara_at';
export const REFRESH_COOKIE = 'sonara_rt';
export const CSRF_COOKIE = 'sonara_csrf';
export const OAUTH_COOKIE = 'sonara_oauth';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Concurrent refreshes (e.g. two tabs) within this window are tolerated, not treated as theft. */
export const REFRESH_RACE_GRACE_MS = 15_000;
