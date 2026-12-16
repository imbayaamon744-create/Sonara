import { SOCKET_EVENTS, type FriendActivity } from '@sonara/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ApiError } from '@/lib/api';
import { acquireSocket, releaseSocket } from '@/lib/socket';
import { toast } from '@/lib/toast';
import { libraryKeys } from '@/features/library/api';
import { socialApi, socialKeys } from './api';

/** Friends' listening, kept live over Socket.IO while mounted. */
export function useFriendActivity(enabled = true) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: socialKeys.activity,
    queryFn: socialApi.activity,
    enabled,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
  useEffect(() => {
    if (!enabled) return;
    const s = acquireSocket();
    const onUpdate = (a: FriendActivity) => {
      qc.setQueryData<FriendActivity[]>(socialKeys.activity, (old = []) => [
        a,
        ...old.filter((x) => x.user.id !== a.user.id),
      ]);
    };
    s.on(SOCKET_EVENTS.activityUpdate, onUpdate);
    return () => {
      s.off(SOCKET_EVENTS.activityUpdate, onUpdate);
      releaseSocket();
    };
  }, [enabled, qc]);
  return query;
}

export function useFollowUser(userId: string, username: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => socialApi.follow(userId, on),
    onSuccess: (_d, on) => {
      toast.success(on ? 'Following' : 'Unfollowed');
      void qc.invalidateQueries({ queryKey: libraryKeys.profile(username) });
      void qc.invalidateQueries({ queryKey: socialKeys.activity });
      void qc.invalidateQueries({ queryKey: ['social'] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Something went wrong. Try again.'),
  });
}
