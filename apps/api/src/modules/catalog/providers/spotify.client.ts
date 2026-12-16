import { fetchJson, HttpError, RateLimiter, type FetchJsonOptions } from '../../../lib/http.js';
import { normalizeIsrc } from '@sonara/shared';
import type { NormalizedAlbum, NormalizedArtist, NormalizedTrack } from '../catalog.types.js';

const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

interface SpImage {
  url: string;
  width?: number | null;
}
export interface SpArtist {
  id: string;
  name: string;
  images?: SpImage[];
  popularity?: number;
  followers?: { total: number };
  genres?: string[];
}
export interface SpAlbum {
  id: string;
  name: string;
  album_type?: string;
  release_date?: string;
  release_date_precision?: 'year' | 'month' | 'day';
  images?: SpImage[];
  artists: SpArtist[];
  label?: string;
}
export interface SpTrack {
  id: string;
  name: string;
  duration_ms: number;
  explicit: boolean;
  popularity?: number;
  track_number?: number;
  disc_number?: number;
  external_ids?: { isrc?: string };
  artists: SpArtist[];
  album?: SpAlbum;
}

/**
 * Spotify Web API — client-credentials flow, metadata only (Spotify does not allow
 * third-party playback of full tracks, and closed recommendations/charts to new apps).
 */
export class SpotifyClient {
  private token: { value: string; expires: number } | null = null;
  private readonly opts: FetchJsonOptions;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    opts: FetchJsonOptions = {},
  ) {
    this.opts = { limiter: new RateLimiter(10, 1_000), ...opts };
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 30_000) return this.token.value;
    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok)
      throw new HttpError(`Spotify token request failed (${res.status})`, res.status, TOKEN_URL);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  }

  private async get<T>(path: string): Promise<T> {
    const token = await this.accessToken();
    return fetchJson<T>(`${API}${path}`, {
      ...this.opts,
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  async searchTracks(q: string, limit = 20): Promise<SpTrack[]> {
    const p = new URLSearchParams({ q, type: 'track', limit: String(Math.min(limit, 50)) });
    return (await this.get<{ tracks: { items: SpTrack[] } }>(`/search?${p.toString()}`)).tracks
      .items;
  }

  async searchArtist(name: string): Promise<SpArtist | null> {
    const p = new URLSearchParams({ q: name, type: 'artist', limit: '5' });
    const items = (await this.get<{ artists: { items: SpArtist[] } }>(`/search?${p.toString()}`))
      .artists.items;
    const exact = items.find((a) => a.name.toLowerCase() === name.toLowerCase());
    return exact ?? null;
  }

  track(id: string): Promise<SpTrack> {
    return this.get<SpTrack>(`/tracks/${encodeURIComponent(id)}`);
  }

  album(id: string): Promise<SpAlbum & { tracks: { items: SpTrack[] } }> {
    return this.get(`/albums/${encodeURIComponent(id)}`);
  }

  artist(id: string): Promise<SpArtist> {
    return this.get<SpArtist>(`/artists/${encodeURIComponent(id)}`);
  }

  async ping(): Promise<boolean> {
    await this.accessToken();
    return true;
  }
}

const biggest = (imgs?: SpImage[]) =>
  [...(imgs ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? null;

export const spotifyArtistOf = (a: SpArtist): NormalizedArtist => ({
  name: a.name,
  imageUrl: biggest(a.images),
  verified: false,
  ids: { spotify: a.id },
});

function releaseDate(al: SpAlbum): string | null {
  if (!al.release_date) return null;
  if (al.release_date_precision === 'year') return `${al.release_date}-01-01`;
  if (al.release_date_precision === 'month') return `${al.release_date}-01`;
  return al.release_date;
}

export function spotifyAlbumOf(al: SpAlbum): NormalizedAlbum {
  const type = al.album_type?.toUpperCase();
  return {
    title: al.name,
    imageUrl: biggest(al.images),
    releaseDate: releaseDate(al),
    albumType: type === 'SINGLE' ? 'SINGLE' : type === 'COMPILATION' ? 'COMPILATION' : 'ALBUM',
    ids: { spotify: al.id },
    artists: al.artists.map(spotifyArtistOf),
  };
}

export function normalizeSpotifyTrack(t: SpTrack, album?: SpAlbum): NormalizedTrack {
  const al = t.album ?? album;
  return {
    title: t.name,
    durationMs: t.duration_ms,
    isrc: t.external_ids?.isrc ? normalizeIsrc(t.external_ids.isrc) : null,
    explicit: t.explicit,
    popularity: t.popularity ?? 0,
    bpm: null,
    trackNumber: t.track_number ?? null,
    discNumber: t.disc_number ?? null,
    ids: { spotify: t.id },
    artists: t.artists.map(spotifyArtistOf),
    album: al ? spotifyAlbumOf(al) : null,
    // Metadata only — playable sources come from other providers via ISRC merge.
    stream: { kind: 'NONE', source: null, ref: null },
    genres: [],
  };
}
