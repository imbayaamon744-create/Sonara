import { fetchJson, RateLimiter, type FetchJsonOptions } from '../../../lib/http.js';
import { popularityFromCount, type NormalizedTrack } from '../catalog.types.js';

const BASE = 'https://api.jamendo.com/v3.0';

export interface JamendoTrack {
  id: string;
  name: string;
  duration: number;
  artist_id: string;
  artist_name: string;
  album_id?: string;
  album_name?: string;
  album_image?: string;
  image?: string;
  releasedate?: string;
  position?: number;
  audiodownload_allowed?: boolean;
  stats?: { listened_total?: number };
  /** Direct MP3 stream URL (present on track lookups). */
  audio?: string;
}

/** mp31 ≈ 96 kbps, mp32 ≈ VBR ~190 kbps. */
export type JamendoFormat = 'mp31' | 'mp32';

export class JamendoClient {
  private readonly opts: FetchJsonOptions;

  constructor(
    private readonly clientId: string,
    opts: FetchJsonOptions = {},
  ) {
    this.opts = { limiter: new RateLimiter(10, 1_000), ...opts };
  }

  async tracksByTag(tag: string, limit = 20): Promise<JamendoTrack[]> {
    return this.tracks({ tags: tag, limit: String(limit), order: 'popularity_month' });
  }

  async search(query: string, limit = 20): Promise<JamendoTrack[]> {
    return this.tracks({ search: query, limit: String(limit), order: 'relevance' });
  }

  async track(id: string, format: JamendoFormat = 'mp32'): Promise<JamendoTrack | null> {
    const [t] = await this.tracks({ id, limit: '1' }, format);
    return t ?? null;
  }

  private async tracks(
    params: Record<string, string>,
    format: JamendoFormat = 'mp32',
  ): Promise<JamendoTrack[]> {
    const q = new URLSearchParams({
      client_id: this.clientId,
      format: 'json',
      include: 'stats',
      audioformat: format,
      ...params,
    });
    const body = await fetchJson<{
      headers: { status: string; error_message?: string };
      results: JamendoTrack[];
    }>(`${BASE}/tracks/?${q.toString()}`, this.opts);
    if (body.headers.status !== 'success') {
      throw new Error(`Jamendo error: ${body.headers.error_message ?? body.headers.status}`);
    }
    return body.results;
  }
}

export function normalizeJamendoTrack(t: JamendoTrack, genres: string[] = []): NormalizedTrack {
  const artist = {
    name: t.artist_name,
    imageUrl: null,
    verified: false,
    ids: { jamendo: t.artist_id },
  };
  return {
    title: t.name,
    durationMs: Math.round(t.duration * 1000),
    isrc: null,
    explicit: false,
    popularity: popularityFromCount(t.stats?.listened_total ?? 0, 2_000_000),
    bpm: null,
    trackNumber: t.position ?? null,
    discNumber: null,
    ids: { jamendo: t.id },
    artists: [artist],
    album:
      t.album_id && t.album_name
        ? {
            title: t.album_name,
            imageUrl: t.album_image || t.image || null,
            releaseDate: t.releasedate ?? null,
            albumType: 'ALBUM',
            ids: { jamendo: t.album_id },
            artists: [artist],
          }
        : null,
    stream: { kind: 'FULL', source: 'jamendo', ref: t.id },
    genres,
  };
}
