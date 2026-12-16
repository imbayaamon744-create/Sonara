import type { AdminPage, AdminReport, AdminTrack, AdminUser } from '@sonara/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { json, mockApi, testUser } from '@/test/fake-api';
import { renderRoute } from '@/test/render';

const page = <T,>(items: T[]): AdminPage<T> => ({
  items,
  total: items.length,
  page: 0,
  pageSize: 25,
});
const stats = {
  users: { total: 12, premium: 3, admins: 1, disabled: 0, newLast7Days: 4 },
  catalog: {
    tracks: 916,
    fullTracks: 256,
    previewTracks: 660,
    hiddenTracks: 0,
    artists: 914,
    albums: 845,
    podcasts: 38,
    episodes: 5199,
  },
  activity: { listensLast24h: 40, listensLast7Days: 300, activeListenersLast7Days: 7 },
  reports: { open: 1 },
};
const bea: AdminUser = {
  id: 'u2',
  email: 'bea@example.com',
  displayName: 'Bea',
  username: 'bea',
  role: 'USER',
  plan: 'FREE',
  disabled: false,
  createdAt: new Date().toISOString(),
};
const song: AdminTrack = {
  id: 't1',
  title: 'Midnight City',
  artists: 'Neon Harbor',
  album: null,
  streamKind: 'FULL',
  hidden: false,
  plays: 9,
  sources: ['audius'],
};
const report: AdminReport = {
  id: 'r1',
  targetType: 'TRACK',
  targetId: 't1',
  targetLabel: 'Midnight City',
  reason: 'Wrong metadata',
  details: 'Artist is misspelled',
  status: 'OPEN',
  reporter: { id: 'u2', displayName: 'Bea' },
  createdAt: new Date().toISOString(),
  resolvedAt: null,
};

function setup() {
  const bodies: Record<string, unknown[]> = {};
  const record = (key: string) => (init: RequestInit) => {
    (bodies[key] ??= []).push(JSON.parse(init.body as string));
    return key.startsWith('PATCH /api/admin/users')
      ? json(200, { ...bea, plan: 'PREMIUM' })
      : json(204);
  };
  const api = mockApi({
    signedIn: true,
    overrides: {
      'GET /api/admin/stats': () => json(200, stats),
      'GET /api/admin/users': () => json(200, page([bea])),
      'GET /api/admin/tracks': () => json(200, page([song])),
      'GET /api/admin/reports': () => json(200, page([report])),
      'PATCH /api/admin/users/u2': record('PATCH /api/admin/users/u2'),
      'PATCH /api/admin/tracks/t1': record('PATCH /api/admin/tracks/t1'),
      'PATCH /api/admin/reports/r1': record('PATCH /api/admin/reports/r1'),
    },
  });
  api.state.user = { ...testUser, role: 'ADMIN' };
  return bodies;
}

describe('admin dashboard', () => {
  it('turns non-admins away', async () => {
    mockApi({ signedIn: true });
    renderRoute('/admin');
    expect(await screen.findByRole('heading', { name: 'Admins only' })).toBeInTheDocument();
  });

  it('shows stats and lets admins change plans, take tracks down and resolve reports', async () => {
    const bodies = setup();
    renderRoute('/admin');
    expect(await screen.findByText('916')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Users' }));
    await userEvent.selectOptions(await screen.findByLabelText('Plan for Bea'), 'PREMIUM');
    await waitFor(() => expect(bodies['PATCH /api/admin/users/u2']).toEqual([{ plan: 'PREMIUM' }]));

    await userEvent.click(screen.getByRole('tab', { name: 'Tracks' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Take down Midnight City' }));
    await waitFor(() => expect(bodies['PATCH /api/admin/tracks/t1']).toEqual([{ hidden: true }]));

    await userEvent.click(screen.getByRole('tab', { name: 'Reports' }));
    const item = (await screen.findByText('Artist is misspelled')).closest('li')!;
    await userEvent.click(within(item).getByRole('button', { name: 'Resolve' }));
    await waitFor(() =>
      expect(bodies['PATCH /api/admin/reports/r1']).toEqual([{ status: 'RESOLVED' }]),
    );
  });
});

describe('reporting content', () => {
  it('sends a report from a profile menu', async () => {
    const sent: unknown[] = [];
    mockApi({
      signedIn: true,
      overrides: {
        'GET /api/users/bea': () =>
          json(200, {
            id: 'u2',
            username: 'bea',
            displayName: 'Bea',
            avatarUrl: null,
            bio: null,
            isPrivate: false,
            isMe: false,
            followerCount: 0,
            followingCount: 0,
            followedByMe: false,
            playlists: [],
            topArtists: [],
          }),
        'POST /api/reports': (init) => {
          sent.push(JSON.parse(init.body as string));
          return json(202, { received: true });
        },
      },
    });
    renderRoute('/user/bea');
    await userEvent.click(await screen.findByRole('button', { name: 'More options for Bea' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Report profile' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report “Bea”' });
    const send = within(dialog).getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Spam or misleading' }));
    await userEvent.click(send);
    await waitFor(() =>
      expect(sent).toEqual([{ targetType: 'USER', targetId: 'u2', reason: 'Spam or misleading' }]),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
