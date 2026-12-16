import { fetchJson, RateLimiter, type FetchJsonOptions } from '../../../lib/http.js';
import { popularityFromCount, type NormalizedTrack } from '../catalog.types.js';

const BASE = 'https://api.audius.co/v1';

type SizedImages = Partial<Record<'150x150' | '480x480' | '1000x1000', string>> | null;

export interface AudiusTrack {
  id: string;
  title: string;
  duration: number;
  genre?: string;
  mood?: string | null;
  isrc?: string | null;
  play_count?: number;
  release_date?: string | null;
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  is_delete?: boolean;
  access?: { stream?: boolean };
  artwork?: SizedImages;
  user: {
    id: string;
    name: string;
    handle: string;
    is_verified?: boolean;
    profile_picture?: SizedImages;
  };
}

export class AudiusClient {
  private readonly opts: FetchJsonOptions;

  constructor(
    private readonly appName: string,
    opts: FetchJsonOptions = {},
  ) {
    this.opts = { limiter: new RateLimiter(10, 1_000), ...opts };
  }

  async trending(genre: string, limit = 25, time: 'week' | 'month' | 'year' | 'allTime' = 'month') {
    const q = new URLSearchParams({ genre, time, limit: String(limit), app_name: this.appName });
    const body = await fetchJson<{ data: AudiusTrack[] }>(
      `${BASE}/tracks/trending?${q.toString()}`,
      this.opts,
    );
    return body.data ?? [];
  }

  async search(query: string, limit = 20): Promise<AudiusTrack[]> {
    const q = new URLSearchParams({ query, limit: String(limit), app_name: this.appName });
    const body = await fetchJson<{ data: AudiusTrack[] }>(
      `${BASE}/tracks/search?${q.toString()}`,
      this.opts,
    );
    return (body.data ?? []).filter(isPlayableAudiusTrack);
  }

  async track(id: string): Promise<AudiusTrack | null> {
    const q = new URLSearchParams({ app_name: this.appName });
    const body = await fetchJson<{ data?: AudiusTrack }>(
      `${BASE}/tracks/${encodeURIComponent(id)}?${q.toString()}`,
      this.opts,
    );
    return body.data ?? null;
  }

  /** Public stream endpoint — redirects to a content node; safe to hand to <audio>. */
  streamUrl(id: string): string {
    const q = new URLSearchParams({ app_name: this.appName });
    return `${BASE}/tracks/${encodeURIComponent(id)}/stream?${q.toString()}`;
  }
}

/** Only publicly streamable, ungated, non-deleted tracks are usable. */
export const isPlayableAudiusTrack = (t: AudiusTrack): boolean =>
  t.is_streamable !== false &&
  !t.is_stream_gated &&
  !t.is_delete &&
  t.access?.stream !== false &&
  t.duration > 0;

const pickImage = (img: SizedImages): string | null =>
  img?.['1000x1000'] ?? img?.['480x480'] ?? img?.['150x150'] ?? null;

export function normalizeAudiusTrack(t: AudiusTrack, genres: string[] = []): NormalizedTrack {
  const artist = {
    name: t.user.name,
    imageUrl: pickImage(t.user.profile_picture ?? null),
    verified: !!t.user.is_verified,
    ids: { audius: t.user.id },
  };
  return {
    title: t.title,
    durationMs: Math.round(t.duration * 1000),
    isrc: t.isrc ?? null,
    explicit: false,
    popularity: popularityFromCount(t.play_count ?? 0, 5_000_000),
    bpm: null,
    trackNumber: null,
    discNumber: null,
    ids: { audius: t.id },
    artists: [artist],
    // Audius tracks are standalone uploads; model each as a single so artwork has a home.
    album: {
      title: t.title,
      imageUrl: pickImage(t.artwork ?? null),
      releaseDate: t.release_date ? t.release_date.slice(0, 10) : null,
      albumType: 'SINGLE',
      ids: { audius: `track-${t.id}` },
      artists: [artist],
    },
    stream: { kind: 'FULL', source: 'audius', ref: t.id },
    genres,
  };
}
