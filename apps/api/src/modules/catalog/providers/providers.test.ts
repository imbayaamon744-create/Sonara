import { describe, expect, it } from 'vitest';
import { popularityFromCount } from '../catalog.types.js';
import { isPlayableAudiusTrack, normalizeAudiusTrack, type AudiusTrack } from './audius.client.js';
import { DeezerClient, normalizeDeezerTrack, type DeezerTrack } from './deezer.client.js';
import { normalizeJamendoTrack } from './jamendo.client.js';

const deezerTrack: DeezerTrack = {
  id: 1877068787,
  title: 'Bellissima (feat. Guest)',
  title_short: 'Bellissima',
  duration: 201,
  rank: 525_718,
  explicit_lyrics: false,
  isrc: 'ITQ002200517',
  bpm: 0,
  track_position: 1,
  disk_number: 1,
  release_date: '2022-09-02',
  artist: { id: 10, name: 'Annalisa', picture_xl: 'https://img/a.jpg' },
  album: { id: 20, title: 'Bellissima', cover_xl: 'https://img/c.jpg', release_date: '2022-09-02' },
  contributors: [
    { id: 10, name: 'Annalisa' },
    { id: 11, name: 'Guest', picture_medium: 'https://img/g.jpg' },
  ],
};

describe('normalizeDeezerTrack', () => {
  it('maps metadata, featured artists and a preview stream reference', () => {
    const t = normalizeDeezerTrack(deezerTrack, ['pop']);
    expect(t.durationMs).toBe(201_000);
    expect(t.isrc).toBe('ITQ002200517');
    expect(t.bpm).toBeNull(); // 0 means unknown
    expect(t.ids).toEqual({ deezer: '1877068787' });
    expect(t.artists.map((a) => a.name)).toEqual(['Annalisa', 'Guest']);
    expect(t.album).toMatchObject({
      title: 'Bellissima',
      albumType: 'SINGLE',
      ids: { deezer: '20' },
    });
    // Signed preview URLs expire — only the id is stored.
    expect(t.stream).toEqual({ kind: 'PREVIEW', source: 'deezer', ref: '1877068787' });
    expect(t.popularity).toBeGreaterThan(80);
    expect(t.genres).toEqual(['pop']);
  });

  it('marks unreadable tracks as not streamable', () => {
    expect(normalizeDeezerTrack({ ...deezerTrack, readable: false }).stream.kind).toBe('NONE');
  });
});

const audiusTrack: AudiusTrack = {
  id: 'bpP18AM',
  title: 'Baila - Rixx',
  duration: 252,
  genre: 'Electronic',
  play_count: 2269,
  release_date: '2026-12-08T19:21:28.519588Z',
  is_streamable: true,
  is_stream_gated: false,
  access: { stream: true },
  artwork: { '480x480': 'https://a/480.jpg', '1000x1000': 'https://a/1000.jpg' },
  user: {
    id: 'EOpmr',
    name: 'RIXX',
    handle: 'rixx',
    is_verified: true,
    profile_picture: { '150x150': 'https://u/150.jpg' },
  },
};

describe('Audius', () => {
  it('normalises to a full stream with single-style album artwork', () => {
    const t = normalizeAudiusTrack(audiusTrack, ['electronic']);
    expect(t.stream).toEqual({ kind: 'FULL', source: 'audius', ref: 'bpP18AM' });
    expect(t.artists[0]).toMatchObject({ name: 'RIXX', verified: true, ids: { audius: 'EOpmr' } });
    expect(t.album).toMatchObject({
      imageUrl: 'https://a/1000.jpg',
      releaseDate: '2026-12-08',
      albumType: 'SINGLE',
    });
  });

  it('filters out gated, deleted or unstreamable tracks', () => {
    expect(isPlayableAudiusTrack(audiusTrack)).toBe(true);
    expect(isPlayableAudiusTrack({ ...audiusTrack, is_stream_gated: true })).toBe(false);
    expect(isPlayableAudiusTrack({ ...audiusTrack, is_delete: true })).toBe(false);
    expect(isPlayableAudiusTrack({ ...audiusTrack, access: { stream: false } })).toBe(false);
  });
});

describe('Jamendo', () => {
  it('normalises to a full stream', () => {
    const t = normalizeJamendoTrack(
      {
        id: '42',
        name: 'Free Song',
        duration: 180,
        artist_id: '7',
        artist_name: 'CC Artist',
        album_id: '3',
        album_name: 'Free LP',
        album_image: 'https://j/a.jpg',
        releasedate: '2020-05-01',
      },
      ['folk'],
    );
    expect(t.stream).toEqual({ kind: 'FULL', source: 'jamendo', ref: '42' });
    expect(t.album).toMatchObject({ title: 'Free LP', ids: { jamendo: '3' } });
  });
});

describe('popularityFromCount', () => {
  it('maps counts onto 0–100 logarithmically', () => {
    expect(popularityFromCount(0, 1000)).toBe(0);
    expect(popularityFromCount(1000, 1000)).toBe(100);
    expect(popularityFromCount(10_000, 1000)).toBe(100);
    const mid = popularityFromCount(31, 1000);
    expect(mid).toBeGreaterThan(40);
    expect(mid).toBeLessThan(60);
  });
});

describe('DeezerClient', () => {
  it('retries in-body quota errors then succeeds', async () => {
    let calls = 0;
    const fetchImpl = (() => {
      calls++;
      const body =
        calls === 1
          ? { error: { code: 4, message: 'Quota limit exceeded' } }
          : { data: [deezerTrack] };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }) as typeof fetch;
    const client = new DeezerClient({ fetchImpl, backoffMs: 1 });
    const list = await client.chartTracks(132, 1);
    expect(list).toHaveLength(1);
    expect(calls).toBe(2);
  });

  it('surfaces non-retryable API errors', async () => {
    const fetchImpl = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { code: 800, message: 'no data' } }), { status: 200 }),
      )) as typeof fetch;
    await expect(new DeezerClient({ fetchImpl, backoffMs: 1 }).track(1)).rejects.toThrow(
      'Deezer error 800',
    );
  });
});
