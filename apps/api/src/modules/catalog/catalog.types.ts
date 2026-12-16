/** Provider-agnostic shapes produced by every MusicProvider adapter. */

export type ProviderKey = 'spotify' | 'deezer' | 'jamendo' | 'audius' | 'musicbrainz' | 'local';

export type ExternalIds = Partial<
  Record<'spotify' | 'deezer' | 'jamendo' | 'audius' | 'mbid', string>
>;

export interface NormalizedArtist {
  name: string;
  imageUrl: string | null;
  verified: boolean;
  ids: ExternalIds;
}

export interface NormalizedAlbum {
  title: string;
  imageUrl: string | null;
  /** ISO date (YYYY-MM-DD) when known. */
  releaseDate: string | null;
  albumType: 'ALBUM' | 'SINGLE' | 'EP' | 'COMPILATION';
  ids: ExternalIds;
  artists: NormalizedArtist[];
}

export interface StreamInfo {
  kind: 'FULL' | 'PREVIEW' | 'NONE';
  source: ProviderKey | null;
  /** Provider reference used to resolve a fresh stream URL at play time (never a signed URL). */
  ref: string | null;
}

export interface NormalizedTrack {
  title: string;
  durationMs: number;
  isrc: string | null;
  explicit: boolean;
  /** 0–100, comparable across providers. */
  popularity: number;
  bpm: number | null;
  trackNumber: number | null;
  discNumber: number | null;
  ids: ExternalIds;
  /** First entry is the primary artist. */
  artists: NormalizedArtist[];
  album: NormalizedAlbum | null;
  stream: StreamInfo;
  /** Canonical genre slugs (see @sonara/shared GENRES). */
  genres: string[];
}

/** Maps an unbounded count (plays, rank) onto 0–100 with a log scale. */
export function popularityFromCount(count: number, ceiling: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  const v = Math.log10(count + 1) / Math.log10(ceiling + 1);
  return Math.max(0, Math.min(100, Math.round(v * 100)));
}
