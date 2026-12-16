import { describe, expect, it } from 'vitest';
import type { NormalizedTrack } from './catalog.types.js';
import { fuzzyKey, mergeTracks, normalizeTitle } from './merge.js';

const base = (over: Partial<NormalizedTrack>): NormalizedTrack => ({
  title: 'Song',
  durationMs: 200_000,
  isrc: null,
  explicit: false,
  popularity: 10,
  bpm: null,
  trackNumber: null,
  discNumber: null,
  ids: {},
  artists: [{ name: 'Artist', imageUrl: null, verified: false, ids: {} }],
  album: null,
  stream: { kind: 'NONE', source: null, ref: null },
  genres: [],
  ...over,
});

describe('normalizeTitle / fuzzyKey', () => {
  it('ignores case, accents, brackets and remaster suffixes', () => {
    expect(normalizeTitle('Café del Mar (feat. X) [Remastered 2011]')).toBe('cafe del mar');
    expect(normalizeTitle('Halo - 2019 Remaster')).toBe('halo');
    expect(fuzzyKey(base({ title: 'HALO' }))).toBe(fuzzyKey(base({ title: 'Halo (Live)' })));
  });
});

describe('mergeTracks', () => {
  it('merges by ISRC, keeping the best stream, all ids and genre union', () => {
    const deezer = base({
      isrc: 'us-rc1-76-07839',
      ids: { deezer: '1' },
      album: {
        title: 'A',
        imageUrl: 'x',
        releaseDate: '2020-01-01',
        albumType: 'ALBUM',
        ids: { deezer: '9' },
        artists: [],
      },
      stream: { kind: 'PREVIEW', source: 'deezer', ref: '1' },
      genres: ['pop'],
      popularity: 80,
    });
    const jamendo = base({
      title: 'Different Title Same Recording',
      isrc: 'USRC17607839',
      ids: { jamendo: 'j1' },
      stream: { kind: 'FULL', source: 'jamendo', ref: 'j1' },
      genres: ['indie'],
      popularity: 20,
    });
    const [merged, ...rest] = mergeTracks([deezer, jamendo]);
    expect(rest).toHaveLength(0);
    expect(merged!.isrc).toBe('USRC17607839');
    expect(merged!.ids).toEqual({ deezer: '1', jamendo: 'j1' });
    expect(merged!.stream).toEqual({ kind: 'FULL', source: 'jamendo', ref: 'j1' });
    expect(merged!.album?.title).toBe('A'); // richer metadata wins
    expect(merged!.genres.sort()).toEqual(['indie', 'pop']);
    expect(merged!.popularity).toBe(80);
  });

  it('falls back to title + primary artist when ISRC is missing', () => {
    const a = base({ title: 'Night Drive', ids: { audius: 'a' }, genres: ['house'] });
    const b = base({ title: 'night drive', ids: { audius: 'a' }, genres: ['techno'] });
    const out = mergeTracks([a, b]);
    expect(out).toHaveLength(1);
    expect(out[0]!.genres.sort()).toEqual(['house', 'techno']);
  });

  it('upgrades a fuzzy match to the ISRC key when a later record has one', () => {
    const noIsrc = base({
      title: 'Glow',
      ids: { audius: 'x' },
      stream: { kind: 'FULL', source: 'audius', ref: 'x' },
    });
    const withIsrc = base({ title: 'Glow', isrc: 'GBAYE0700001', ids: { deezer: '5' } });
    const third = base({ title: 'Other', isrc: 'GBAYE0700001', ids: { spotify: 's' } });
    const out = mergeTracks([noIsrc, withIsrc, third]);
    expect(out).toHaveLength(1);
    expect(out[0]!.ids).toEqual({ audius: 'x', deezer: '5', spotify: 's' });
    expect(out[0]!.stream.kind).toBe('FULL');
  });

  it('keeps distinct songs by different artists apart', () => {
    const a = base({
      title: 'Home',
      artists: [{ name: 'One', imageUrl: null, verified: false, ids: {} }],
    });
    const b = base({
      title: 'Home',
      artists: [{ name: 'Two', imageUrl: null, verified: false, ids: {} }],
    });
    expect(mergeTracks([a, b])).toHaveLength(2);
  });

  it('drops invalid ISRCs instead of merging on them', () => {
    const a = base({ title: 'A', isrc: 'garbage' });
    const b = base({ title: 'B', isrc: 'garbage' });
    const out = mergeTracks([a, b]);
    expect(out).toHaveLength(2);
    expect(out.every((t) => t.isrc === null)).toBe(true);
  });
});
