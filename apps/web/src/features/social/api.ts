import type { FriendActivity, NowPlayingInput, UserRef } from '@sonara/shared';
import { api } from '@/lib/api';

export interface FollowListItem extends UserRef {
  followedByMe: boolean;
}

export const socialKeys = {
  activity: ['social', 'activity'] as const,
  list: (username: string, which: 'followers' | 'following') =>
    ['social', which, username.toLowerCase()] as const,
};

export const socialApi = {
  follow: (userId: string, on: boolean) =>
    api<void>(`/api/me/following/${encodeURIComponent(userId)}`, { method: on ? 'PUT' : 'DELETE' }),
  activity: () => api<FriendActivity[]>('/api/me/friends/activity'),
  list: (username: string, which: 'followers' | 'following') =>
    api<FollowListItem[]>(`/api/users/${encodeURIComponent(username)}/${which}`),
  nowPlaying: (body: NowPlayingInput) =>
    api<void>('/api/me/player/now-playing', { method: 'POST', body }),
};
