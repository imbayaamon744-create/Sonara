import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { parseLrc, type LyricsResponse } from '@sonara/shared';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { fetchJson, HttpError, RateLimiter } from '../../lib/http.js';

/** LRCLIB record (https://lrclib.net/docs). */
interface LrclibRecord {
  trackName: string;
  artistName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

const BASE = 'https://lrclib.net/api';
const FOUND_TTL = 7 * 24 * 3600;
const MISSING_TTL = 24 * 3600;
/** A search hit must be within this many seconds of the track's length. */
const DURATION_SLACK_S = 4;

/** Synced lyrics from LRCLIB (free, no key), cached in Redis — including "no lyrics" answers. */
@Injectable()
export class LyricsService {
  private readonly logger = new Logger(LyricsService.name);
  private readonly limiter = new RateLimiter(5, 1000);
  /** Replaceable in tests. */
  fetchImpl: typeof fetch = (...args) => fetch(...args);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async forTrack(trackId: string): Promise<LyricsResponse | null> {
    const key = `lyrics:v1:${trackId}`;
    const hit = await this.cache.get<LyricsResponse | { missing: true }>(key);
    if (hit) return 'missing' in hit ? null : hit;

    const t = await this.prisma.track.findUnique({
      where: { id: trackId },
      select: {
        title: true,
        durationMs: true,
        album: { select: { title: true } },
        artists: {
          orderBy: { position: 'asc' },
          take: 1,
          select: { artist: { select: { name: true } } },
        },
      },
    });
    if (!t) throw new NotFoundException('Track not found');
    const artist = t.artists[0]?.artist.name;
    if (!artist) return null;

    let rec: LrclibRecord | null;
    try {
      rec = await this.lookup(t.title, artist, t.album?.title ?? null, t.durationMs);
    } catch (e) {
      // Upstream trouble — don't cache, so the next request retries.
      this.logger.warn(`LRCLIB lookup failed: ${(e as Error).message}`);
      return null;
    }
    const res = rec ? toResponse(rec) : null;
    if (res) await this.cache.set(key, res, FOUND_TTL);
    else await this.cache.set(key, { missing: true }, MISSING_TTL);
    return res;
  }

  private async lookup(
    title: string,
    artist: string,
    album: string | null,
    durationMs: number,
  ): Promise<LrclibRecord | null> {
    const opts = { limiter: this.limiter, retries: 1, timeoutMs: 8000, fetchImpl: this.fetchImpl };
    const exact = new URLSearchParams({
      track_name: title,
      artist_name: artist,
      duration: String(Math.round(durationMs / 1000)),
    });
    if (album) exact.set('album_name', album);
    try {
      const r = await fetchJson<LrclibRecord>(`${BASE}/get?${exact.toString()}`, opts);
      if (hasLyrics(r)) return r;
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 404)) throw e;
    }
    // Fuzzy fallback: titles/albums often differ slightly between providers.
    const q = new URLSearchParams({ track_name: cleanTitle(title), artist_name: artist });
    const list = await fetchJson<LrclibRecord[]>(`${BASE}/search?${q.toString()}`, opts);
    const target = durationMs / 1000;
    const close = list
      .filter((r) => hasLyrics(r) && Math.abs(r.duration - target) <= DURATION_SLACK_S)
      .sort(
        (a, b) =>
          Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics) ||
          Math.abs(a.duration - target) - Math.abs(b.duration - target),
      );
    return close[0] ?? null;
  }
}

const hasLyrics = (r: LrclibRecord) => r.instrumental || !!r.syncedLyrics || !!r.plainLyrics;

/** Drops "(feat. …)", "- Remastered 2011" and similar suffixes that LRCLIB rarely carries. */
export function cleanTitle(title: string): string {
  return (
    title
      .replace(/\s*[([](feat\.?|ft\.?|with)\s[^)\]]*[)\]]/gi, '')
      .replace(/\s+-\s+(.*remaster.*|.*version.*|live.*|radio edit)$/i, '')
      .trim() || title
  );
}

function toResponse(r: LrclibRecord): LyricsResponse {
  const synced = r.syncedLyrics ? parseLrc(r.syncedLyrics) : null;
  return {
    source: 'lrclib',
    synced: synced?.length ? synced : null,
    plain: r.plainLyrics?.trim() || null,
    instrumental: r.instrumental,
  };
}
