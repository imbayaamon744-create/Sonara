import type {
  AuthProviders,
  AuthUser,
  LoginInput,
  RegisterInput,
  SessionResponse,
} from '@sonara/shared';
import { api, refreshSession } from '@/lib/api';

export const authKeys = {
  me: ['auth', 'me'] as const,
  providers: ['auth', 'providers'] as const,
};

/**
 * Current user, or `null` when signed out. Uses the always-200 session probe; if only the
 * refresh cookie is left (access token expired), refreshes once and asks again.
 * Network/5xx failures still throw.
 */
export async function fetchMe(signal?: AbortSignal): Promise<AuthUser | null> {
  const first = await api<SessionResponse>('/api/auth/session', { signal });
  if (first.user || !first.refreshable) return first.user;
  if (!(await refreshSession())) return null;
  return (await api<SessionResponse>('/api/auth/session', { signal })).user;
}

export const fetchProviders = () => api<AuthProviders>('/api/auth/providers');
export const login = (body: LoginInput) =>
  api<AuthUser>('/api/auth/login', { method: 'POST', body });
export const register = (body: RegisterInput) =>
  api<AuthUser>('/api/auth/register', { method: 'POST', body });
export const logout = () => api<void>('/api/auth/logout', { method: 'POST' });
export const logoutAll = () => api<void>('/api/auth/logout-all', { method: 'POST' });
