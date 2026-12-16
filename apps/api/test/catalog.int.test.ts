import type {
  AlbumDetail,
  ArtistDetail,
  GenreDetail,
  GenreSummary,
  PlaylistDetail,
  RadioResponse,
  SearchResults,
  SearchSuggestion,
  StreamResponse,
} from '@sonara/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { seedSystemPlaylists } from '../src/modules/catalog/catalog.persist.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('catalog, search, streams and radio (integration)', () => {
  let t: TestApp;
  let me: TestClient;
  let ids: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    const importer = t.app.get(CatalogImporter);
    const tracks = [
      fakeTrack('Midnight City', 'Neon Harbor', {
        genres: ['electronic'],
        popularity: 90,
        album: 'Night Drive',
        isrc: 'USAAA2400001',
      }),
      fakeTrack('Ocean Lights', 'Neon Harbor', {
        genres: ['electronic'],
        popularity: 70,
        album: 'Night Drive',
      }),
      fakeTrack('Pulse', 'Neon Harbor', {
        genres: ['electronic', 'dance'],
        popularity: 60,
        album: 'Night Drive',
      }),
      fakeTrack('Static Bloom', 'Neon Harbor', { genres: ['electronic'], popularity: 40 }),
      fakeTrack('Glass Rivers', 'Aurora Vale', { genres: ['electronic'], popularity: 80 }),
      fakeTrack('Velvet Sky', 'Aurora Vale', { genres: ['electronic'], popularity: 50 }),
      fakeTrack('Copper Moon', 'Kilo Drift', { genres: ['electronic', 'house'], popularity: 65 }),
      fakeTrack('Saturday Swing', 'Blue Note Trio', {
        genres: ['jazz'],
        popularity: 55,
        source: 'jamendo',
      }),
      fakeTrack('Preview Only Song', 'Deezer Star', {
        genres: ['pop'],
        popularity: 95,
        source: 'deezer',
      }),
      // Same ISRC as "Midnight City" from another provider → must merge, not duplicate.
      fakeTrack('Midnight City', 'Neon Harbor', {
        isrc: 'USAAA2400001',
        source: 'deezer',
        genres: ['electronic'],
      }),
    ];
    const trackIds = await importer.importTracks(tracks);
    const rows = await t.prisma.track.findMany({
      where: { id: { in: trackIds } },
      select: { id: true, title: true },
    });
    ids = Object.fromEntries(rows.map((r) => [r.title, r.id]));
    const genreIds = new Map((await t.prisma.genre.findMany()).map((g) => [g.slug, g.id]));
    await seedSystemPlaylists(t.prisma, genreIds, []);
    me = await t.signUp('Catalog Tester');
  }, 180_000);

  afterAll(async () => t?.close());

  it('requires sign-in for catalog routes', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/genres' });
    expect(res.statusCode).toBe(401);
  });

  it('merges duplicates across providers by ISRC', async () => {
    const n = await t.prisma.track.count({ where: { isrc: 'USAAA2400001' } });
    expect(n).toBe(1);
    const merged = await t.prisma.track.findFirstOrThrow({ where: { isrc: 'USAAA2400001' } });
    expect(merged.deezerId).toBeTruthy();
    expect(merged.audiusId).toBeTruthy();
    expect(merged.streamKind).toBe('FULL'); // full stream wins over a preview
  });

  it('lists genres and genre pages with essentials playlists', async () => {
    const genres = await me.get<GenreSummary[]>('/api/genres');
    expect(genres.status).toBe(200);
    expect(genres.body.length).toBeGreaterThanOrEqual(20);
    const g = await me.get<GenreDetail>('/api/genres/electronic');
    expect(g.body.topTracks[0]?.title).toBe('Midnight City');
    expect(g.body.playlists.map((p) => p.title)).toContain('Electronic Essentials');
    expect(g.body.artists.map((a) => a.name)).toEqual(
      expect.arrayContaining(['Neon Harbor', 'Aurora Vale']),
    );
    expect(g.headers['cache-control']).toMatch(/private/);
    expect((await me.get('/api/genres/not-a-genre')).status).toBe(404);
  });

  it('returns album, artist and playlist details', async () => {
    const track = await me.get<{ album: { id: string } }>(`/api/tracks/${ids['Ocean Lights']}`);
    const album = await me.get<AlbumDetail>(`/api/albums/${track.body.album.id}`);
    expect(album.body.title).toBe('Night Drive');
    expect(album.body.tracks.map((x) => x.title)).toEqual(
      expect.arrayContaining(['Midnight City', 'Ocean Lights', 'Pulse']),
    );
    expect(album.body.totalDurationMs).toBeGreaterThan(0);

    const artistId = album.body.artists[0]!.id;
    const artist = await me.get<ArtistDetail>(`/api/artists/${artistId}`);
    expect(artist.body.name).toBe('Neon Harbor');
    expect(artist.body.topTracks[0]?.title).toBe('Midnight City');
    expect(artist.body.albums.map((a) => a.title)).toContain('Night Drive');
    expect(artist.body.singles.map((a) => a.title)).toContain('Static Bloom (Single)');
    expect(artist.body.related.map((a) => a.name)).toContain('Aurora Vale');

    const essentials = await t.prisma.playlist.findUniqueOrThrow({
      where: { systemKey: 'genre:electronic:essentials' },
    });
    const pl = await me.get<PlaylistDetail>(`/api/playlists/${essentials.id}`);
    expect(pl.body.items.length).toBeGreaterThan(3);
    expect(pl.body.editable).toBe(false);
  });

  it('batch-loads tracks in request order', async () => {
    const want = [ids['Pulse']!, ids['Glass Rivers']!, ids['Midnight City']!];
    const res = await me.get<{ id: string }[]>(`/api/tracks?ids=${want.join(',')}`);
    expect(res.body.map((x) => x.id)).toEqual(want);
  });

  it('search tolerates typos and partial words and picks a top result', async () => {
    const typo = await me.get<SearchResults>('/api/search?q=midnite%20citty');
    expect(typo.body.tracks[0]?.title).toBe('Midnight City');

    const partial = await me.get<SearchResults>('/api/search?q=neon%20harb');
    expect(partial.body.artists[0]?.name).toBe('Neon Harbor');
    expect(partial.body.top?.type).toBe('artist');

    const byArtist = await me.get<SearchResults>('/api/search?q=aurora&type=track');
    expect(byArtist.body.tracks.map((x) => x.title)).toEqual(
      expect.arrayContaining(['Glass Rivers', 'Velvet Sky']),
    );
    expect(byArtist.body.artists).toEqual([]); // filtered to tracks only
  });

  it('treats LIKE wildcards in queries literally', async () => {
    const res = await me.get<SearchResults>('/api/search?q=%25%25%25&type=track');
    expect(res.status).toBe(200);
    expect(res.body.tracks).toEqual([]);
  });

  it('suggests as you type', async () => {
    const res = await me.get<SearchSuggestion[]>('/api/search/suggest?q=glass');
    expect(res.body[0]).toMatchObject({
      type: 'track',
      label: 'Glass Rivers',
      sublabel: 'Aurora Vale',
    });
  });

  it('imports provider results when local search is thin — once per query', async () => {
    t.fakes.audius.searchResults = [
      fakeTrack('Zephyr Waltz', 'Orchestra Nova', { popularity: 30 }),
    ];
    const first = await me.get<SearchResults>('/api/search?q=zephyr%20waltz');
    expect(first.body.tracks.map((x) => x.title)).toContain('Zephyr Waltz');
    const calls = t.fakes.audius.searchCalls.length;
    await me.get('/api/search?q=zephyr%20waltz&type=track&offset=0');
    expect(t.fakes.audius.searchCalls.length).toBe(calls);
  });

  it('validates search input', async () => {
    expect((await me.get('/api/search?q=')).status).toBe(400);
    expect((await me.get('/api/search?q=x&type=bogus')).status).toBe(400);
  });

  it('resolves fresh stream URLs, capping quality by plan', async () => {
    const res = await me.get<StreamResponse>(
      `/api/tracks/${ids['Glass Rivers']}/stream?quality=very_high`,
    );
    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('FULL');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(t.fakes.audius.streamCalls.at(-1)?.quality).toBe('normal'); // Free plan cap
  });

  it('falls back to a Deezer preview when the full source fails', async () => {
    t.fakes.audius.failStreams = true;
    try {
      const res = await me.get<StreamResponse>(
        `/api/tracks/${ids['Midnight City']}/stream?quality=low`,
      );
      expect(res.body.kind).toBe('PREVIEW');
      expect(res.body.durationMs).toBe(30_000);
    } finally {
      t.fakes.audius.failStreams = false;
    }
  });

  it('reports unplayable tracks clearly', async () => {
    const orphan = await t.prisma.track.create({ data: { title: 'Ghost', durationMs: 1000 } });
    const res = await me.get<{ code: string }>(`/api/tracks/${orphan.id}/stream`);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_PLAYABLE');
  });

  it('builds track radio: seed first, no duplicates, diversified', async () => {
    const res = await me.get<RadioResponse>(
      `/api/radio?seed=track:${ids['Midnight City']}&limit=8`,
    );
    expect(res.status).toBe(200);
    expect(res.body.seed.title).toBe('Midnight City Radio');
    expect(res.body.tracks[0]?.id).toBe(ids['Midnight City']);
    const trackIds = res.body.tracks.map((x) => x.id);
    expect(new Set(trackIds).size).toBe(trackIds.length);
    expect(res.body.tracks.map((x) => x.title)).not.toContain('Saturday Swing'); // other genre, no link
  });

  it('uses co-listening: tracks other listeners played with the seed rank higher', async () => {
    const others = await Promise.all([t.signUp('A'), t.signUp('B'), t.signUp('C')]);
    for (const u of others) {
      await t.prisma.listeningHistory.createMany({
        data: [
          { userId: u.userId, trackId: ids['Pulse']!, msPlayed: 100_000 },
          { userId: u.userId, trackId: ids['Saturday Swing']!, msPlayed: 100_000 },
        ],
      });
    }
    const res = await me.get<RadioResponse>(`/api/radio?seed=track:${ids['Pulse']}&limit=6`);
    expect(res.body.tracks.slice(0, 3).map((x) => x.title)).toContain('Saturday Swing');
  });

  it('rejects malformed radio seeds', async () => {
    expect((await me.get('/api/radio?seed=evil')).status).toBe(400);
    expect((await me.get('/api/radio?seed=artist:nope')).status).toBe(404);
  });

  it('refreshes the global chart from the charts provider', async () => {
    t.fakes.deezer.charts = [
      fakeTrack('Chart Topper', 'Hit Maker', { source: 'deezer', popularity: 99 }),
      fakeTrack('Runner Up', 'Hit Maker', { source: 'deezer', popularity: 98 }),
    ];
    await me.get('/api/browse/charts'); // kicks off the background refresh
    await expect
      .poll(
        async () =>
          (
            await me.get<{ global: PlaylistDetail | null }>('/api/browse/charts')
          ).body.global?.items.map((i) => i.track.title),
        {
          timeout: 10_000,
        },
      )
      .toEqual(['Chart Topper', 'Runner Up']);
  });

  it('lists new releases newest first', async () => {
    await t.app
      .get(CatalogImporter)
      .importTracks([fakeTrack('Fresh Cut', 'New Act', { releaseDate: '2026-12-01' })]);
    await t.redis.flushall();
    const res = await me.get<{ title: string }[]>('/api/browse/new-releases');
    expect(res.body[0]?.title).toBe('Fresh Cut (Single)');
  });

  it('health reports each provider from a live probe', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health' });
    expect(res.json<{ checks: Record<string, string> }>().checks).toMatchObject({
      database: 'up',
      redis: 'up',
      deezer: 'up',
      audius: 'up',
      spotify: 'disabled',
      storage: 'disabled',
    });
  });
});
