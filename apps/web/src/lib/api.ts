import { AUTH_ERROR_CODES } from '@sonara/shared';
import { env } from './env';

/** Normalised API failure. `code` is a stable machine-readable reason (see AUTH_ERROR_CODES). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Let the request outlive the page (used when saving playback state on page hide). */
  keepalive?: boolean;
  /** Internal: prevents refresh/CSRF retry loops. */
  retried?: boolean;
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Auth endpoints whose 401s mean "wrong credentials / no session", never "refresh and retry". */
const NO_REFRESH = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
];

let csrfToken: Promise<string> | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionLost: (() => void) | null = null;

/** Called once the session is definitively gone (refresh failed) so the UI can react. */
export function setSessionLostHandler(handler: (() => void) | null): void {
  onSessionLost = handler;
}

async function raw(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${env.apiUrl}${path}`, { credentials: 'include', ...init });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'Can’t reach Sonara — check your connection and try again.', 'NETWORK');
  }
}

async function toError(res: Response): Promise<ApiError> {
  let body: { message?: unknown; code?: unknown; details?: unknown } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    /* non-JSON error body */
  }
  const message =
    typeof body.message === 'string' ? body.message : `Request failed (${res.status})`;
  return new ApiError(
    res.status,
    message,
    typeof body.code === 'string' ? body.code : undefined,
    body.details,
  );
}

/** Fetches (and caches) the CSRF token; the matching httpOnly cookie is set by the same call. */
function getCsrfToken(force = false): Promise<string> {
  if (!csrfToken || force) {
    csrfToken = raw('/api/auth/csrf', { method: 'GET' })
      .then(async (res) => {
        if (!res.ok) throw await toError(res);
        return ((await res.json()) as { csrfToken: string }).csrfToken;
      })
      .catch((e: unknown) => {
        csrfToken = null;
        throw e;
      });
  }
  return csrfToken;
}

/**
 * Single-flight refresh: concurrent 401s share one /refresh call. A REFRESH_RACE (another
 * tab rotated first) still counts as success — that tab's new cookies are already ours.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await raw('/api/auth/refresh', {
        method: 'POST',
        headers: { 'X-CSRF-Token': await getCsrfToken() },
      });
      if (res.ok) return true;
      const err = await toError(res);
      if (err.code === AUTH_ERROR_CODES.refreshRace) return true;
      if (err.code === AUTH_ERROR_CODES.csrfInvalid) {
        const retry = await raw('/api/auth/refresh', {
          method: 'POST',
          headers: { 'X-CSRF-Token': await getCsrfToken(true) },
        });
        return retry.ok;
      }
      return false;
    } catch {
      return false;
    } finally {
      // Let later 401s (e.g. after the next expiry) trigger a fresh refresh.
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, req: ApiRequest = {}): Promise<T> {
  const method = req.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';
  if (UNSAFE.has(method)) headers['X-CSRF-Token'] = await getCsrfToken();

  const res = await raw(path, {
    method,
    headers,
    body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
    signal: req.signal,
    keepalive: req.keepalive,
  });

  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  const err = await toError(res);
  if (!req.retried) {
    // Stale CSRF token (e.g. cookie expired) → fetch a new one and retry once.
    if (err.code === AUTH_ERROR_CODES.csrfInvalid) {
      await getCsrfToken(true);
      return api<T>(path, { ...req, retried: true });
    }
    // Expired (or evicted) access cookie → refresh once, then retry.
    const authFailure =
      err.status === 401 &&
      (err.code === AUTH_ERROR_CODES.tokenExpired || err.code === AUTH_ERROR_CODES.unauthenticated);
    if (authFailure && !NO_REFRESH.includes(path)) {
      if (await refreshSession()) return api<T>(path, { ...req, retried: true });
      onSessionLost?.();
    }
  }
  throw err;
}

/** Test hook: forget cached CSRF/refresh state. */
export function resetApiState(): void {
  csrfToken = null;
  refreshing = null;
}
