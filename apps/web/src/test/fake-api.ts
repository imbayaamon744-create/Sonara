import type { AuthUser } from '@sonara/shared';
import { vi } from 'vitest';
import { resetApiState } from '@/lib/api';

export const testUser: AuthUser = {
  id: 'u1',
  email: 'ada@example.com',
  role: 'USER',
  plan: 'FREE',
  emailVerified: false,
  hasPassword: true,
  connectedAccounts: [],
  profile: { username: 'ada', displayName: 'Ada Lovelace', avatarUrl: null },
};

type Handler = (init: RequestInit & { url: string }) => Response | Promise<Response>;

export const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/**
 * Stubs `fetch` with an in-memory Sonara auth API. `signedIn` sets the initial session;
 * `overrides` replace individual routes (key: "METHOD /path"; `*` matches one path segment).
 */
export function mockApi({
  signedIn = false,
  google = false,
  overrides = {},
}: { signedIn?: boolean; google?: boolean; overrides?: Record<string, Handler> } = {}) {
  resetApiState();
  const state = { user: signedIn ? testUser : null };
  const calls: string[] = [];
  const routes: Record<string, Handler> = {
    'GET /api/auth/csrf': () => json(200, { csrfToken: 'csrf-token' }),
    'GET /api/auth/providers': () => json(200, { password: true, google }),
    'GET /api/auth/session': () => json(200, { user: state.user, refreshable: false }),
    'GET /api/auth/me': () =>
      state.user
        ? json(200, state.user)
        : json(401, { message: 'Not signed in', code: 'UNAUTHENTICATED' }),
    'POST /api/auth/refresh': () =>
      state.user
        ? json(200, state.user)
        : json(401, { message: 'Not signed in', code: 'REFRESH_INVALID' }),
    'POST /api/auth/login': () => ((state.user = testUser), json(200, testUser)),
    'POST /api/auth/register': () => ((state.user = testUser), json(201, testUser)),
    'POST /api/auth/logout': () => ((state.user = null), json(204)),
    'POST /api/auth/logout-all': () => ((state.user = null), json(204)),
    ...overrides,
  };
  const fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const key = `${init.method ?? 'GET'} ${url.pathname}`;
    calls.push(key);
    // Exact match first, then patterns where "*" matches one path segment.
    const handler =
      routes[key] ??
      Object.entries(routes).find(
        ([k]) =>
          k.includes('*') &&
          new RegExp(`^${k.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}$`).test(
            key,
          ),
      )?.[1];
    return Promise.resolve(
      handler ? handler({ ...init, url: url.href }) : json(404, { message: 'Not found' }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return { state, calls, fetchMock };
}
