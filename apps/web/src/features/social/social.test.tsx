import { SOCKET_EVENTS, type FriendActivity } from '@sonara/shared';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { track } from '@/test/fake-engine';
import { renderRoute } from '@/test/render';

const fake = vi.hoisted(() => {
  const handlers = new Map<string, (p: unknown) => void>();
  return {
    handlers,
    socket: {
      on: (e: string, h: (p: unknown) => void) => void handlers.set(e, h),
      off: (e: string) => void handlers.delete(e),
    },
  };
});
vi.mock('@/lib/socket', () => ({
  acquireSocket: () => fake.socket,
  releaseSocket: () => undefined,
  emitAck: () => Promise.resolve({ ok: true, data: null }),
}));

const bea = { id: 'u2', username: 'bea', displayName: 'Bea', avatarUrl: null };
const activity = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  user: bea,
  track: track('Old Song'),
  context: null,
  playedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
  live: false,
  ...over,
});
let followCalls: string[];

beforeEach(() => {
  followCalls = [];
  let following = false;
  mockApi({
    signedIn: true,
    overrides: {
      'GET /api/me/friends/activity': () => json(200, [activity()]),
      'GET /api/users/bea': () =>
        json(200, {
          id: 'u2',
          username: 'bea',
          displayName: 'Bea',
          avatarUrl: null,
          bio: null,
          isPrivate: false,
          isMe: false,
          followerCount: following ? 1 : 0,
          followingCount: 0,
          followedByMe: following,
          playlists: [],
          topArtists: [],
        }),
      'PUT /api/me/following/u2': () => {
        following = true;
        followCalls.push('PUT');
        return json(204);
      },
    },
  });
});

describe('social', () => {
  it('lists friend activity and updates it live', async () => {
    renderRoute('/friends');
    const list = await screen.findByRole('list', { name: 'Friend activity' });
    expect(within(list).getByText('Old Song')).toBeInTheDocument();
    expect(within(list).getByText('2 hr')).toBeInTheDocument();

    act(() =>
      fake.handlers.get(SOCKET_EVENTS.activityUpdate)?.(
        activity({ track: track('New Song'), live: true, playedAt: new Date().toISOString() }),
      ),
    );
    expect(await within(list).findByText('New Song')).toBeInTheDocument();
    expect(within(list).queryByText('Old Song')).not.toBeInTheDocument();
    expect(within(list).getByText('Listening now')).toBeInTheDocument();
  });

  it('follows someone from their profile', async () => {
    renderRoute('/user/bea');
    await userEvent.click(await screen.findByRole('button', { name: 'Follow Bea' }));
    expect(await screen.findByRole('button', { name: 'Unfollow Bea' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(followCalls).toEqual(['PUT']);
  });
});
