import { fetchJson, RateLimiter, type FetchJsonOptions } from '../../../lib/http.js';
import {
  popularityFromCount,
  type NormalizedArtist,
  type NormalizedTrack,
} from '../catalog.types.js';

const BASE = 'https://api.deezer.com';

export interface DeezerArtist {
  id: number;
  name: string;
  picture_xl?: string;
  picture_big?: string;
  picture_medium?: string;
}
export interface DeezerAlbum {
  id: number;
  title: string;
  cover_xl?: string;
  cover_big?: string;
  cover_medium?: string;
  release_date?: string;
  record_type?: string;
}
export interface DeezerAlbumFull extends DeezerAlbum {
  artist?: DeezerArtist;
  contributors?: DeezerArtist[];
  label?: string;
  upc?: string;
  nb_tracks?: number;
  tracks?: { data: DeezerTrack[] };
}
export interface DeezerPlaylist {
  id: number;
  title: string;
  description?: string;
  picture_xl?: string;
  picture_big?: string;
  tracks?: { data: DeezerTrack[] };
}
export interface DeezerTrack {
  id: number;
  title: string;
  title_short?: string;
  duration: number;
  rank?: number;
  explicit_lyrics?: boolean;
  isrc?: string;
  bpm?: number;
  track_position?: number;
  disk_number?: number;
  release_date?: string;
  readable?: boolean;
  preview?: string;
  artist: DeezerArtist;
  album?: DeezerAlbum;
  contributors?: (DeezerArtist & { role?: string })[];
}
interface DeezerList<T> {
  data: T[];
  total?: number;
  error?: { code: number; message: string };
}

/** Deezer reports quota errors (code 4) with HTTP 200 — treat them as retryable. */
const isQuotaError = (body: unknown): boolean =>
  typeof body === 'object' &&
  body != null &&
  (body as { error?: { code?: number } }).error?.code === 4;

export class DeezerClient {
  private readonly opts: FetchJsonOptions;

  constructor(opts: FetchJsonOptions = {}) {
    // Deezer's public quota is 50 requests / 5 s per IP; stay comfortably below it.
    this.opts = { limiter: new RateLimiter(40, 5_000), isRetryableBody: isQuotaError, ...opts };
  }

  private async get<T>(path: string): Promise<T> {
    const body = await fetchJson<T & { error?: { code: number; message: string } }>(
      `${BASE}${path}`,
      this.opts,
    );
    if (body && typeof body === 'object' && 'error' in body && body.error) {
      throw new Error(`Deezer error ${body.error.code}: ${body.error.message}`);
    }
    return body;
  }

  async chartTracks(genreId: number, limit = 50): Promise<DeezerTrack[]> {
    return (await this.get<DeezerList<DeezerTrack>>(`/chart/${genreId}/tracks?limit=${limit}`))
      .data;
  }

  async searchTracks(query: string, limit = 25): Promise<DeezerTrack[]> {
    const q = encodeURIComponent(query);
    return (
      await this.get<DeezerList<DeezerTrack>>(`/search/track?q=${q}&order=RANKING&limit=${limit}`)
    ).data;
  }

  /** Full track (includes ISRC, BPM, release date, contributors and a fresh preview URL). */
  async track(id: number | string): Promise<DeezerTrack> {
    return this.get<DeezerTrack>(`/track/${id}`);
  }

  async album(id: number | string): Promise<DeezerAlbumFull> {
    return this.get<DeezerAlbumFull>(`/album/${id}`);
  }

  async artist(id: number | string): Promise<DeezerArtist & { nb_fan?: number }> {
    return this.get<DeezerArtist & { nb_fan?: number }>(`/artist/${id}`);
  }

  async artistTop(id: number | string, limit = 10): Promise<DeezerTrack[]> {
    return (await this.get<DeezerList<DeezerTrack>>(`/artist/${id}/top?limit=${limit}`)).data;
  }

  async relatedArtists(id: number | string, limit = 20): Promise<DeezerArtist[]> {
    return (await this.get<DeezerList<DeezerArtist>>(`/artist/${id}/related?limit=${limit}`)).data;
  }

  async playlist(id: number | string): Promise<DeezerPlaylist> {
    return this.get<DeezerPlaylist>(`/playlist/${id}`);
  }
}

/** Deezer CDN URLs are signed with `exp=<unix seconds>`; returns that expiry if present. */
export function deezerUrlExpiry(url: string): Date | null {
  const m = /exp=(\d{9,11})/.exec(url);
  return m ? new Date(Number(m[1]) * 1000) : null;
}

export const deezerArtistOf = (a: DeezerArtist): NormalizedArtist => ({
  name: a.name,
  imageUrl: a.picture_xl ?? a.picture_big ?? a.picture_medium ?? null,
  verified: false,
  ids: { deezer: String(a.id) },
});

/** Deezer rank is roughly 0–1,000,000. */
const DEEZER_RANK_CEILING = 1_000_000;

export function normalizeDeezerTrack(t: DeezerTrack, genres: string[] = []): NormalizedTrack {
  const main = deezerArtistOf(t.artist);
  const featured = (t.contributors ?? []).filter((c) => c.id !== t.artist.id).map(deezerArtistOf);
  const album = t.album
    ? {
        title: t.album.title,
        imageUrl: t.album.cover_xl ?? t.album.cover_big ?? t.album.cover_medium ?? null,
        releaseDate: t.album.release_date ?? t.release_date ?? null,
        albumType:
          t.album.record_type === 'single'
            ? ('SINGLE' as const)
            : t.album.record_type === 'ep'
              ? ('EP' as const)
              : t.album.record_type === 'compile'
                ? ('COMPILATION' as const)
                : t.album.title.trim().toLowerCase() ===
                    (t.title_short ?? t.title).trim().toLowerCase()
                  ? ('SINGLE' as const)
                  : ('ALBUM' as const),
        ids: { deezer: String(t.album.id) },
        artists: [main],
      }
    : null;
  return {
    title: t.title,
    durationMs: Math.max(0, Math.round(t.duration * 1000)),
    isrc: t.isrc ?? null,
    explicit: !!t.explicit_lyrics,
    popularity: popularityFromCount(t.rank ?? 0, DEEZER_RANK_CEILING),
    bpm: t.bpm && t.bpm > 0 ? t.bpm : null,
    trackNumber: t.track_position ?? null,
    discNumber: t.disk_number ?? null,
    ids: { deezer: String(t.id) },
    artists: [main, ...featured],
    album,
    // Deezer only serves 30 s previews; the signed preview URL is resolved at play time.
    stream:
      t.readable === false
        ? { kind: 'NONE', source: null, ref: null }
        : { kind: 'PREVIEW', source: 'deezer', ref: String(t.id) },
    genres,
  };
}
