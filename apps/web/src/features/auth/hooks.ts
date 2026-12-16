import type { AuthUser, LoginInput, RegisterInput } from '@sonara/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { setSessionLostHandler } from '@/lib/api';
import * as authApi from './auth-api';
import { authKeys } from './auth-api';

export function useSession() {
  const query = useQuery({
    queryKey: authKeys.me,
    queryFn: ({ signal }) => authApi.fetchMe(signal),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return {
    user: query.data ?? null,
    status: query.isPending
      ? ('loading' as const)
      : query.data
        ? ('authenticated' as const)
        : ('anonymous' as const),
    error: query.error,
    refetch: query.refetch,
  };
}

/** Mount once: when a refresh definitively fails, drop the cached user (RequireAuth redirects). */
export function useSessionLostListener() {
  const qc = useQueryClient();
  useEffect(() => {
    setSessionLostHandler(() => qc.setQueryData<AuthUser | null>(authKeys.me, null));
    return () => setSessionLostHandler(null);
  }, [qc]);
}

export function useAuthProviders() {
  return useQuery({
    queryKey: authKeys.providers,
    queryFn: authApi.fetchProviders,
    staleTime: Infinity,
  });
}

function useSignedIn() {
  const qc = useQueryClient();
  return (user: AuthUser) => {
    // A different user may have signed in: drop everything cached for the previous one.
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    qc.setQueryData(authKeys.me, user);
  };
}

export function useLogin() {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: (input: LoginInput) => authApi.login(input),
    onSuccess: signedIn,
  });
}

export function useRegister() {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: (input: RegisterInput) => authApi.register(input),
    onSuccess: signedIn,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ everywhere }: { everywhere?: boolean } = {}) =>
      everywhere ? authApi.logoutAll() : authApi.logout(),
    onSettled: () => {
      // Signed out locally even if the network call failed.
      qc.removeQueries({
        predicate: (q) => q.queryKey[0] !== 'auth' || q.queryKey[1] !== 'providers',
      });
      qc.setQueryData(authKeys.me, null);
    },
  });
}
