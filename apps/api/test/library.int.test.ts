import type {
  AuthUser,
  ContainsResponse,
  HomeResponse,
  LibraryFolder,
  LibraryResponse,
  LikedTrack,
  Page,
  PlaylistDetail,
  PlaylistSummary,
  Preferences,
  PublicProfile,
} from '@sonara/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { seedSystemPlaylists } from '../src/modules/catalog/catalog.persist.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('library, playlists, home and profiles (integration)', () => {
  let t: TestApp;
  let me: TestClient;
  let other: TestClient;
  let ids: string[];
  let albumId: string;
  let artistId: string;

  beforeAll(async () => {
    t = await createTestApp();
    ids = await t.app.get(CatalogImporter).importTracks([
      fakeTrack('Alpha', 'Neon Harbor', {
        genres: ['electronic'],
        popularity: 90,
        album: 'Night Drive',
      }),
      fakeTrack('Bravo', 'Neon Harbor', {
        genres: ['electronic'],
        popularity: 80,
        album: 'Night Drive',
      }),
      fakeTrack('Charlie', 'Aurora Vale', { genres: ['electronic'], popularity: 70 }),
      fakeTrack('Delta', 'Aurora Vale', { genres: ['electronic', 'pop'], popularity: 60 }),
      fakeTrack('Echo', 'Kilo Drift', { genres: ['house'], popularity: 50 }),
      fakeTrack('Foxtrot', 'Kilo Drift', { genres: ['house'], popularity: 40 }),
      fakeTrack('Golf', 'Blue Note Trio', { genres: ['jazz'], popularity: 30 }),
      fakeTrack('Hotel', 'Blue Note Trio', { genres: ['jazz'], popularity: 20 }),
    ]);
    const first = await t.prisma.track.findUniqueOrThrow({
      where: { id: ids[0] },
      select: { albumId: true, artists: { select: { artistId: true } } },
    });
    albumId = first.albumId!;
    artistId = first.artists[0]!.artistId;
    const genreIds = new Map((await t.prisma.genre.findMany()).map((g) => [g.slug, g.id]));
    await seedSystemPlaylists(t.prisma, genreIds, []);
    me = await t.signUp('Library Owner');
    other = await t.signUp('Someone Else');
  }, 180_000);

  afterAll(async () => t?.close());

  it('likes tracks idempotently, lists them newest first and answers "contains"', async () => {
    const [a, b, c] = ids as [string, string, string];
    expect((await me.send('PUT', `/api/me/library/track/${a}`)).status).toBe(204);
    await me.send('PUT', `/api/me/library/track/${b}`);
    await me.send('PUT', `/api/me/library/track/${b}`); // again: no duplicate
    const liked = await me.get<Page<LikedTrack>>('/api/me/likes');
    expect(liked.body.total).toBe(2);
    expect(liked.body.items.map((i) => i.track.title)).toEqual(['Bravo', 'Alpha']);
    const has = await me.get<ContainsResponse>(`/api/me/library/contains?type=track&ids=${a},${c}`);
    expect(has.body).toEqual({ [a]: true, [c]: false });
    await me.send('DELETE', `/api/me/library/track/${a}`);
    expect((await me.get<Page<LikedTrack>>('/api/me/likes')).body.total).toBe(1);
    expect((await me.send('PUT', '/api/me/library/track/nope')).status).toBe(404);
    expect((await me.send('PUT', `/api/me/library/song/${a}`)).status).toBe(400);
  });

  it('saves albums and follows artists, keeping follower counts right', async () => {
    await me.send('PUT', `/api/me/library/album/${albumId}`);
    await me.send('PUT', `/api/me/library/artist/${artistId}`);
    await me.send('PUT', `/api/me/library/artist/${artistId}`);
    await other.send('PUT', `/api/me/library/artist/${artistId}`);
    const artist = await t.prisma.artist.findUniqueOrThrow({ where: { id: artistId } });
    expect(artist.followerCount).toBe(2);
    await other.send('DELETE', `/api/me/library/artist/${artistId}`);
    expect(
      (await t.prisma.artist.findUniqueOrThrow({ where: { id: artistId } })).followerCount,
    ).toBe(1);
    const lib = await me.get<LibraryResponse>('/api/me/library');
    expect(lib.body.albums.map((a) => a.title)).toEqual(['Night Drive']);
    expect(lib.body.artists.map((a) => a.name)).toEqual(['Neon Harbor']);
    expect(lib.body.likedCount).toBe(1);
  });

  it('creates, edits and deletes playlists with track add / insert / reorder / remove', async () => {
    const [a, b, c, d] = ids as [string, string, string, string];
    const created = await me.send<PlaylistSummary>('POST', '/api/playlists', {});
    expect(created.status).toBe(201);
    expect(created.body.title).toBe('My playlist #1');
    const pid = created.body.id;

    await me.send('POST', `/api/playlists/${pid}/tracks`, { trackIds: [a, b] });
    await me.send('POST', `/api/playlists/${pid}/tracks`, { trackIds: [c], position: 0 });
    const dup = await me.send<{ added: number }>('POST', `/api/playlists/${pid}/tracks`, {
      trackIds: [a, d],
      skipDuplicates: true,
    });
    expect(dup.body.added).toBe(1);
    let pl = await me.get<PlaylistDetail>(`/api/playlists/${pid}`);
    expect(pl.body.items.map((i) => i.track.title)).toEqual(['Charlie', 'Alpha', 'Bravo', 'Delta']);
    expect(pl.body.editable).toBe(true);

    // Move "Delta" to the top, then "Charlie" to the end.
    const item = (title: string) => pl.body.items.find((i) => i.track.title === title)!.itemId;
    await me.send('POST', `/api/playlists/${pid}/tracks/reorder`, {
      itemId: item('Delta'),
      toIndex: 0,
    });
    await me.send('POST', `/api/playlists/${pid}/tracks/reorder`, {
      itemId: item('Charlie'),
      toIndex: 3,
    });
    pl = await me.get<PlaylistDetail>(`/api/playlists/${pid}`);
    expect(pl.body.items.map((i) => i.track.title)).toEqual(['Delta', 'Alpha', 'Bravo', 'Charlie']);

    const removed = await me.send<{ removed: number }>(
      'POST',
      `/api/playlists/${pid}/tracks/remove`,
      {
        itemIds: [item('Alpha')],
      },
    );
    expect(removed.body.removed).toBe(1);

    const renamed = await me.send<PlaylistSummary>('PATCH', `/api/playlists/${pid}`, {
      title: 'Road trip',
      description: 'Windows down',
      isPublic: false,
    });
    expect(renamed.body).toMatchObject({ title: 'Road trip', isPublic: false, trackCount: 3 });
    expect((await me.send('PATCH', `/api/playlists/${pid}`, { title: '' })).status).toBe(400);

    // Private: invisible to others.
    expect((await other.get(`/api/playlists/${pid}`)).status).toBe(404);
    expect(
      (await other.send('POST', `/api/playlists/${pid}/tracks`, { trackIds: [a] })).status,
    ).toBe(404);

    expect((await me.send('DELETE', `/api/playlists/${pid}`)).status).toBe(204);
    expect((await me.get(`/api/playlists/${pid}`)).status).toBe(404);
  });

  it('only owners edit, unless the playlist is collaborative', async () => {
    const [a, b] = ids as [string, string];
    const pid = (await me.send<PlaylistSummary>('POST', '/api/playlists', { title: 'Shared' })).body
      .id;
    expect(
      (await other.send('POST', `/api/playlists/${pid}/tracks`, { trackIds: [a] })).status,
    ).toBe(403);
    expect((await other.send('PATCH', `/api/playlists/${pid}`, { title: 'Mine now' })).status).toBe(
      403,
    );
    await me.send('PATCH', `/api/playlists/${pid}`, { isCollaborative: true });
    expect(
      (await other.send('POST', `/api/playlists/${pid}/tracks`, { trackIds: [b] })).status,
    ).toBe(201);
    const pl = await other.get<PlaylistDetail>(`/api/playlists/${pid}`);
    expect(pl.body.editable).toBe(true);
    expect(pl.body.items[0]?.addedBy?.displayName).toBe('Someone Else');
    expect(pl.body.imageUrl).toBe(pl.body.items[0]?.track.album?.imageUrl ?? null);
  });

  it('saves other people’s public playlists but not your own', async () => {
    const theirs = (
      await other.send<PlaylistSummary>('POST', '/api/playlists', { title: 'Their mix' })
    ).body.id;
    const mine = (await me.send<PlaylistSummary>('POST', '/api/playlists', { title: 'My own' }))
      .body.id;
    expect((await me.send('PUT', `/api/me/library/playlist/${theirs}`)).status).toBe(204);
    expect((await me.send('PUT', `/api/me/library/playlist/${mine}`)).status).toBe(404);
    const lib = await me.get<LibraryResponse>('/api/me/library');
    expect(lib.body.playlists.find((p) => p.id === theirs)).toMatchObject({ owned: false });
    expect(lib.body.playlists.find((p) => p.id === mine)).toMatchObject({ owned: true });
  });

  it('organises playlists in folders and refuses folder cycles', async () => {
    const outer = (await me.send<LibraryFolder>('POST', '/api/me/folders', { name: 'Moods' })).body;
    const inner = (
      await me.send<LibraryFolder>('POST', '/api/me/folders', { name: 'Chill', parentId: outer.id })
    ).body;
    expect(inner.parentId).toBe(outer.id);
    expect(
      (await me.send('PATCH', `/api/me/folders/${outer.id}`, { parentId: inner.id })).status,
    ).toBe(403);
    const pid = (
      await me.send<PlaylistSummary>('POST', '/api/playlists', {
        title: 'Rainy day',
        folderId: inner.id,
      })
    ).body.id;
    let lib = await me.get<LibraryResponse>('/api/me/library');
    expect(lib.body.playlists.find((p) => p.id === pid)?.folderId).toBe(inner.id);
    // Others can't use your folders.
    expect((await other.send('POST', '/api/playlists', { folderId: inner.id })).status).toBe(404);
    await me.send('DELETE', `/api/me/folders/${outer.id}`);
    lib = await me.get<LibraryResponse>('/api/me/library');
    expect(lib.body.folders).toEqual([]);
    expect(lib.body.playlists.find((p) => p.id === pid)?.folderId).toBeNull();
  });

  it('builds a home feed with personal mixes, charts and recently played', async () => {
    const fresh = await t.signUp('New Listener');
    const first = await fresh.get<HomeResponse>('/api/me/home');
    expect(first.status).toBe(200);
    const sections = Object.fromEntries(first.body.sections.map((s) => [s.id, s]));
    expect(sections['made-for-you']?.items.length).toBeGreaterThan(0);
    expect(sections['popular-playlists']?.items.length).toBeGreaterThan(0);
    expect(sections['genres']?.items.length).toBeGreaterThanOrEqual(20);
    expect(sections['recent']).toBeUndefined();

    // Mixes are real playlists, private to their owner.
    const mix = sections['made-for-you']!.items[0]!;
    expect(mix.type).toBe('playlist');
    const mixId = mix.type === 'playlist' ? mix.playlist.id : '';
    const detail = await fresh.get<PlaylistDetail>(`/api/playlists/${mixId}`);
    expect(detail.body.kind).toBe('MIX');
    expect(detail.body.editable).toBe(false);
    expect((await other.get(`/api/playlists/${mixId}`)).status).toBe(404);

    await fresh.send('POST', '/api/me/player/history', {
      trackId: ids[0],
      msPlayed: 60_000,
      completed: true,
      context: { type: 'album', id: albumId },
    });
    const again = await fresh.get<HomeResponse>('/api/me/home');
    const recent = again.body.sections.find((s) => s.id === 'recent');
    expect(recent?.items[0]).toMatchObject({ type: 'album', album: { id: albumId } });
    expect(again.body.quickPicks[0]).toMatchObject({ type: 'album' });
  });

  it('shows public profiles and updates your own profile and preferences', async () => {
    const lib = await me.get<{ profile: { username: string } }>('/api/auth/me');
    const username = lib.body.profile.username;
    const mine = await me.get<PublicProfile>(`/api/users/${username}`);
    expect(mine.body).toMatchObject({ isMe: true, displayName: 'Library Owner' });
    const seen = await other.get<PublicProfile>(`/api/users/${username}`);
    expect(seen.body.isMe).toBe(false);
    // Private playlists don't show to others.
    expect(seen.body.playlists.every((p) => p.isPublic)).toBe(true);

    const updated = await me.send<AuthUser>('PATCH', '/api/me/profile', {
      displayName: 'Renamed',
      bio: 'Hi',
    });
    expect(updated.body.profile.displayName).toBe('Renamed');

    const prefs = await me.send<Required<Preferences>>('PATCH', '/api/me/preferences', {
      streamingQuality: 'high',
      showRecentlyPlayed: false,
    });
    expect(prefs.body).toMatchObject({
      streamingQuality: 'high',
      showRecentlyPlayed: false,
      language: 'en',
    });
    expect((await me.send('PATCH', '/api/me/preferences', { language: 'xx' })).status).toBe(400);
    expect((await me.get<Required<Preferences>>('/api/me/preferences')).body.streamingQuality).toBe(
      'high',
    );
    expect((await me.get('/api/users/does-not-exist')).status).toBe(404);
  });
});
