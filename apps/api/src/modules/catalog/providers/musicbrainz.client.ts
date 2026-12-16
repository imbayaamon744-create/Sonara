import { fetchJson, HttpError, RateLimiter, type FetchJsonOptions } from '../../../lib/http.js';
import type { NormalizedTrack } from '../catalog.types.js';

const BASE = 'https://musicbrainz.org/ws/2';
export const COVER_ART_BASE = 'https://coverartarchive.org';

interface MbArtistCredit {
  name: string;
  artist: { id: string; name: string };
}
interface MbRelease {
  id: string;
  title: string;
  date?: string;
  status?: string;
  'release-group'?: { id: string; 'primary-type'?: string };
}
export interface MbRecording {
  id: string;
  title: string;
  length?: number | null;
  isrcs?: string[];
  'artist-credit'?: MbArtistCredit[];
  releases?: MbRelease[];
}

/**
 * MusicBrainz (fallback metadata) + Cover Art Archive. No key; MusicBrainz requires a
 * descriptive User-Agent and allows ~1 request/second.
 */
export class MusicBrainzClient {
  private readonly opts: FetchJsonOptions;

  constructor(userAgent: string, opts: FetchJsonOptions = {}) {
    this.opts = {
      limiter: new RateLimiter(1, 1_100),
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      ...opts,
    };
  }

  async recordingsByIsrc(isrc: string): Promise<MbRecording[]> {
    const p = new URLSearchParams({ inc: 'artist-credits+releases+isrcs', fmt: 'json' });
    try {
      const body = await fetchJson<{ recordings?: MbRecording[] }>(
        `${BASE}/isrc/${encodeURIComponent(isrc)}?${p.toString()}`,
        { ...this.opts, retries: 1 },
      );
      return body.recordings ?? [];
    } catch {
      return [];
    }
  }

  /** Recording with its releases (the ISRC endpoint does not include releases). */
  async recording(mbid: string): Promise<MbRecording | null> {
    const p = new URLSearchParams({ inc: 'artist-credits+releases+isrcs', fmt: 'json' });
    try {
      return await fetchJson<MbRecording>(
        `${BASE}/recording/${encodeURIComponent(mbid)}?${p.toString()}`,
        {
          ...this.opts,
          retries: 1,
        },
      );
    } catch {
      return null;
    }
  }

  async searchRecordings(query: string, limit = 10): Promise<MbRecording[]> {
    const p = new URLSearchParams({ query, limit: String(limit), fmt: 'json' });
    const body = await fetchJson<{ recordings?: MbRecording[] }>(
      `${BASE}/recording?${p.toString()}`,
      this.opts,
    );
    return body.recordings ?? [];
  }

  async ping(): Promise<boolean> {
    try {
      await fetchJson(`${BASE}/genre/all?limit=1&fmt=json`, { ...this.opts, retries: 0 });
      return true;
    } catch (e) {
      // 503 is MusicBrainz' rate-limit response: the service is up, just throttling us.
      if (e instanceof HttpError && e.status === 503) return true;
      throw e;
    }
  }
}

/** Front cover (500px) for a release — the archive redirects to the image or 404s. */
export const coverArtUrl = (releaseMbid: string, size: 250 | 500 | 1200 = 500): string =>
  `${COVER_ART_BASE}/release/${releaseMbid}/front-${size}`;

export function normalizeMbRecording(r: MbRecording): NormalizedTrack {
  const credits = r['artist-credit'] ?? [];
  // Prefer the earliest official release (original album over compilations/reissues).
  const release = [...(r.releases ?? [])].sort(
    (a, b) =>
      Number(b.status === 'Official') - Number(a.status === 'Official') ||
      (a.date ?? '9999').localeCompare(b.date ?? '9999'),
  )[0];
  const artists = credits.map((c) => ({
    name: c.artist.name,
    imageUrl: null,
    verified: false,
    ids: { mbid: c.artist.id },
  }));
  return {
    title: r.title,
    durationMs: r.length ?? 0,
    isrc: r.isrcs?.[0] ?? null,
    explicit: false,
    popularity: 0,
    bpm: null,
    trackNumber: null,
    discNumber: null,
    ids: { mbid: r.id },
    artists,
    album: release
      ? {
          title: release.title,
          imageUrl: coverArtUrl(release.id),
          releaseDate:
            release.date && /^\d{4}-\d{2}-\d{2}$/.test(release.date) ? release.date : null,
          albumType: release['release-group']?.['primary-type'] === 'Single' ? 'SINGLE' : 'ALBUM',
          ids: { mbid: release.id },
          artists,
        }
      : null,
    stream: { kind: 'NONE', source: null, ref: null },
    genres: [],
  };
}
