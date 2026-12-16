import type {
  HomeResponse,
  LibraryResponse,
  PlaylistDetail,
  Preferences,
  TrackSummary,
} from '@sonara/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { json, mockApi, testUser } from '@/test/fake-api';
import { renderRoute } from '@/test/render';

const track = (id: string, title: string): TrackSummary => ({
  id,
  title,
  durationMs: 200_000,
  explicit: false,
  streamKind: 'FULL',
  popularity: 50,
  artists: [{ id: 'ar1', name: 'Neon Harbor' }],
  album: { id: 'al1', title: 'Night Drive', imageUrl: null },
});

const owner = { id: testUser.id, displayName: 'Ada Lovelace', username: 'ada' };
const playlist = (overrides: Partial<PlaylistDetail> = {}): PlaylistDetail => ({
  id: 'p1',
  title: 'Road trip',
  description: null,
  imageUrl: null,
  kind: 'USER',
  owner,
  trackCount: 3,
  isPublic: true,
  isCollaborative: false,
  totalDurationMs: 600_000,
  followerCount: 0,
  genre: null,
  editable: true,
  items: ['One', 'Two', 'Three'].map((t, i) => ({
    itemId: `i${i + 1}`,
    addedAt: '2026-01-01T00:00:00.000Z',
    addedBy: null,
    track: track(`t${i + 1}`, t),
  })),
  ...overrides,
});

const library: LibraryResponse = {
  likedCount: 2,
  playlists: [
    { ...playlist(), folderId: null, owned: true, addedAt: '2026-02-01T00:00:00.000Z' },
    {
      ...playlist({
        id: 'p2',
        title: 'Chill Vibes',
        owner: { id: 'u2', displayName: 'Bea', username: 'bea' },
      }),
      folderId: null,
      owned: false,
      addedAt: '2026-03-01T00:00:00.000Z',
    },
  ],
  folders: [],
  albums: [
    {
      id: 'al1',
      title: 'Night Drive',
      imageUrl: null,
      albumType: 'ALBUM',
      releaseDate: '2026-01-01',
      artists: [{ id: 'ar1', name: 'Neon Harbor' }],
      addedAt: '2026-01-15T00:00:00.000Z',
    },
  ],
  artists: [],
};

let calls: { key: string; body: unknown }[];
let liked: Set<string>;
let prefs: Required<Preferences>;

beforeEach(() => {
  calls = [];
  liked = new Set();
  prefs = {
    language: 'en',
    streamingQuality: 'auto',
    allowExplicit: true,
    showListeningActivity: true,
    showRecentlyPlayed: true,
  };
  const record = (key: string) => (init: RequestInit & { url: string }) => {
    calls.push({ key, body: init.body ? JSON.parse(init.body as string) : undefined });
    return json(204);
  };
  mockApi({
    signedIn: true,
    overrides: {
      'GET /api/me/library': () => json(200, library),
      'GET /api/me/library/contains': (init) => {
        const ids = new URL(init.url).searchParams.get('ids')!.split(',');
        return json(200, Object.fromEntries(ids.map((id) => [id, liked.has(id)])));
      },
      'PUT /api/me/library/track/*': (init) => {
        liked.add(init.url.split('/').pop()!);
        return record('like')(init);
      },
      'GET /api/playlists/p1': () => json(200, playlist()),
      'POST /api/playlists/p1/tracks/reorder': record('reorder'),
      'POST /api/playlists/p1/tracks/remove': (init) => {
        record('remove')(init);
        return json(200, { removed: 1 });
      },
      'GET /api/me/preferences': () => json(200, prefs),
      'PATCH /api/me/preferences': (init) => {
        prefs = { ...prefs, ...(JSON.parse(init.body as string) as Preferences) };
        calls.push({ key: 'prefs', body: JSON.parse(init.body as string) });
        return json(200, prefs);
      },
      'GET /api/me/home': () =>
        json(200, {
          quickPicks: [{ type: 'playlist', playlist: playlist() }],
          sections: [
            {
              id: 'made-for-you',
              title: 'Made for you',
              items: [
                {
                  type: 'playlist',
                  playlist: playlist({ id: 'm1', title: 'Daily Mix 1', kind: 'MIX' }),
                },
              ],
            },
            {
              id: 'genres',
              title: 'Genres & moods',
              items: [
                {
                  type: 'genre',
                  genre: { slug: 'jazz', name: 'Jazz', color: '#123456', imageUrl: null },
                },
              ],
            },
          ],
        } satisfies HomeResponse),
      'GET /api/me/player/queue': () =>
        json(200, {
          trackIds: [],
          currentIndex: -1,
          positionMs: 0,
          shuffle: false,
          repeat: 'OFF',
          context: null,
          tracks: [],
          updatedAt: null,
        }),
    },
  });
});

describe('home', () => {
  it('shows quick picks, personal mixes and genre tiles', async () => {
    renderRoute('/');
    const picks = await screen.findByRole('list', { name: 'Quick picks' });
    expect(within(picks).getByRole('link', { name: /Liked Songs/ })).toHaveAttribute(
      'href',
      '/collection/tracks',
    );
    expect(await within(picks).findByRole('link', { name: 'Road trip' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Made for you' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Daily Mix 1' })).toHaveAttribute(
      'href',
      '/playlist/m1',
    );
    expect(screen.getByRole('link', { name: 'Jazz' })).toHaveAttribute('href', '/genre/jazz');
  });
});

describe('playlist page', () => {
  it('reorders with Move down (optimistically) and removes a track', async () => {
    renderRoute('/playlist/p1');
    const list = await screen.findByRole('list', { name: 'Road trip tracks' });
    await userEvent.click(within(list).getByRole('button', { name: 'Move One down' }));
    const titles = () =>
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent);
    await waitFor(() => expect(titles()[0]).toContain('Two'));
    expect(calls.find((c) => c.key === 'reorder')?.body).toEqual({ itemId: 'i1', toIndex: 1 });

    await userEvent.click(within(list).getByRole('button', { name: 'More options for Three' }));
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Remove from this playlist' }),
    );
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'remove')?.body).toEqual({ itemIds: ['i3'] }),
    );
  });

  it('likes a track with the heart button', async () => {
    renderRoute('/playlist/p1');
    const list = await screen.findByRole('list', { name: 'Road trip tracks' });
    const row = within(list).getAllByRole('listitem')[0]!;
    await userEvent.click(within(row).getByRole('button', { name: 'Save to Liked Songs' }));
    expect(
      await within(row).findByRole('button', { name: 'Remove from Liked Songs' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(calls.some((c) => c.key === 'like')).toBe(true);
  });

  it('lets the owner edit details from the menu', async () => {
    renderRoute('/playlist/p1');
    const main = await screen.findByRole('main');
    await userEvent.click(
      await within(main).findByRole('button', { name: 'More options for Road trip' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit details' }));
    expect(await screen.findByRole('dialog', { name: 'Edit details' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Road trip');
  });
});

describe('library page', () => {
  it('filters by type and sorts alphabetically', async () => {
    renderRoute('/library');
    const main = await screen.findByRole('main');
    const list = await within(main).findByRole('list', { name: 'Your Library' });
    expect(within(list).getByText('Liked Songs')).toBeInTheDocument();
    expect(within(list).getByText('Night Drive')).toBeInTheDocument();

    await userEvent.click(within(main).getByRole('button', { name: 'Albums' }));
    await waitFor(() => expect(within(list).queryByText('Road trip')).not.toBeInTheDocument());
    expect(within(list).getByText('Night Drive')).toBeInTheDocument();
    await userEvent.click(within(main).getByRole('button', { name: 'Clear filter' }));

    await userEvent.click(within(main).getByRole('button', { name: /^Sort by/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Alphabetical' }));
    // Pinned items (Liked Songs) stay first; the rest are A→Z.
    const titles = within(list)
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '');
    const order = ['Chill Vibes', 'Night Drive', 'Road trip'].map((t) =>
      titles.findIndex((x) => x.includes(t)),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe('settings', () => {
  it('saves account preferences', async () => {
    renderRoute('/settings');
    const sw = await screen.findByRole('switch', { name: 'Allow explicit content' });
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    await userEvent.click(sw);
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'prefs')?.body).toEqual({ allowExplicit: false }),
    );
    await userEvent.selectOptions(screen.getByLabelText('Streaming quality'), 'high');
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ streamingQuality: 'high' }));
  });
});
