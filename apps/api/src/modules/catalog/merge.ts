import { normalizeIsrc } from '@sonara/shared';
import type { ExternalIds, NormalizedTrack, StreamInfo } from './catalog.types.js';

const STREAM_RANK: Record<StreamInfo['kind'], number> = { FULL: 2, PREVIEW: 1, NONE: 0 };

/** Lower-cases, strips accents, bracketed suffixes ("(feat. X)", "[Remastered]") and punctuation. */
export function normalizeTitle(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]\s*/g, ' ')
    .replace(/\s+-\s+.*(remaster|version|edit|mix).*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Secondary de-dup key when ISRC is missing: normalised title + primary artist. */
export function fuzzyKey(t: Pick<NormalizedTrack, 'title' | 'artists'>): string {
  return `${normalizeTitle(t.title)}|${normalizeTitle(t.artists[0]?.name ?? '')}`;
}

const mergeIds = (a: ExternalIds, b: ExternalIds): ExternalIds => ({ ...b, ...a });

/** Metadata richness: prefer the record with ISRC, album, artwork and release date. */
const richness = (t: NormalizedTrack): number =>
  (t.isrc ? 4 : 0) +
  (t.album ? 2 : 0) +
  (t.album?.imageUrl ? 1 : 0) +
  (t.album?.releaseDate ? 1 : 0);

function mergePair(a: NormalizedTrack, b: NormalizedTrack): NormalizedTrack {
  const [base, other] = richness(a) >= richness(b) ? [a, b] : [b, a];
  const stream = STREAM_RANK[a.stream.kind] >= STREAM_RANK[b.stream.kind] ? a.stream : b.stream;
  return {
    ...base,
    isrc: base.isrc ?? other.isrc,
    explicit: base.explicit || other.explicit,
    popularity: Math.max(base.popularity, other.popularity),
    bpm: base.bpm ?? other.bpm,
    ids: mergeIds(base.ids, other.ids),
    stream,
    genres: [...new Set([...base.genres, ...other.genres])],
  };
}

/**
 * De-duplicates tracks across providers. Primary key: ISRC. Fallback: normalised
 * title + primary artist. Merged records keep the richest metadata, the best stream
 * (full > preview), the union of provider ids and the union of genres.
 */
export function mergeTracks(tracks: readonly NormalizedTrack[]): NormalizedTrack[] {
  const byKey = new Map<string, NormalizedTrack>();
  const alias = new Map<string, string>(); // fuzzy key → canonical key

  for (const raw of tracks) {
    const t: NormalizedTrack = { ...raw, isrc: normalizeIsrc(raw.isrc) };
    const fk = fuzzyKey(t);
    const primary = t.isrc ? `isrc:${t.isrc}` : null;
    const existingKey = (primary && byKey.has(primary) ? primary : null) ?? alias.get(fk) ?? null;

    if (existingKey) {
      const merged = mergePair(byKey.get(existingKey)!, t);
      // An ISRC discovered via a later record upgrades the canonical key.
      const newKey = merged.isrc ? `isrc:${merged.isrc}` : existingKey;
      if (newKey !== existingKey) byKey.delete(existingKey);
      byKey.set(newKey, merged);
      alias.set(fk, newKey);
      alias.set(fuzzyKey(merged), newKey);
    } else {
      const key = primary ?? `fuzzy:${fk}`;
      byKey.set(key, t);
      alias.set(fk, key);
    }
  }
  return [...byKey.values()];
}
