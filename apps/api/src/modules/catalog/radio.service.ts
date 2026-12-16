import { Injectable, NotFoundException } from '@nestjs/common';
import type { RadioResponse, TrackSummary } from '@sonara/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CatalogImporter } from './catalog.importer.js';
import { toTrack, trackSelect } from './catalog.mappers.js';
import { ProviderRegistry } from './provider-registry.js';

export interface Seeds {
  trackIds: string[];
  artistIds: string[];
  genreIds: string[];
}

export interface RecommendOptions {
  limit: number;
  /** Track ids to leave out (already heard, in the seed, …). */
  exclude?: string[];
  /** Max tracks per primary artist (diversity). */
  perArtist?: number;
  /** Varies the mix from day to day (and per user) without being random per request. */
  salt?: string;
}

const W = { coListen: 3, relatedArtist: 1.5, sameArtist: 1.2, genre: 1 } as const;

/** Stable pseudo-random in [0, 1) from a string — deterministic per salt. */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100_000) / 100_000;
}

/**
 * Caps each primary artist at `perArtist` while keeping score order. If that leaves too
 * few tracks, the overflow is appended so the list is never shorter than it could be.
 */
export function diversify<T extends { artists: { id: string }[] }>(
  ranked: T[],
  perArtist: number,
  limit: number,
): T[] {
  const counts = new Map<string, number>();
  const picked: T[] = [];
  const overflow: T[] = [];
  for (const t of ranked) {
    const a = t.artists[0]?.id ?? '';
    const n = counts.get(a) ?? 0;
    if (n < perArtist) {
      picked.push(t);
      counts.set(a, n + 1);
    } else overflow.push(t);
    if (picked.length >= limit) break;
  }
  return [...picked, ...overflow].slice(0, limit);
}

/**
 * In-house recommendations (Spotify closed its recommendation APIs to new apps):
 * co-listening ("people who played X also played…") + same/related artists + genre
 * neighbours, weighted, popularity-boosted and diversified by artist.
 */
@Injectable()
export class RadioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProviderRegistry,
    private readonly importer: CatalogImporter,
    private readonly cache: CacheService,
  ) {}

  async radio(seed: string, limit: number): Promise<RadioResponse> {
    const [type, id] = seed.split(':') as [RadioResponse['seed']['type'], string];
    const { seeds, title, lead } = await this.resolveSeed(type, id);
    const day = new Date().toISOString().slice(0, 10);
    const tracks = await this.recommend(seeds, {
      limit: lead ? limit - 1 : limit,
      exclude: lead ? [lead.id] : [],
      perArtist: type === 'artist' ? Math.ceil(limit / 3) : 3,
      salt: `${seed}:${day}`,
    });
    return { seed: { type, id, title }, tracks: lead ? [lead, ...tracks] : tracks };
  }

  private async resolveSeed(
    type: string,
    id: string,
  ): Promise<{ seeds: Seeds; title: string; lead?: TrackSummary }> {
    if (type === 'track') {
      const t = await this.prisma.track.findUnique({
        where: { id },
        select: { ...trackSelect, genres: { select: { genreId: true } } },
      });
      if (!t) throw new NotFoundException('Track not found');
      return {
        seeds: {
          trackIds: [id],
          artistIds: t.artists.map((a) => a.artist.id),
          genreIds: t.genres.map((g) => g.genreId),
        },
        title: `${t.title} Radio`,
        lead: toTrack(t),
      };
    }
    if (type === 'artist') {
      const a = await this.prisma.artist.findUnique({
        where: { id },
        select: { name: true, genres: { select: { genreId: true } } },
      });
      if (!a) throw new NotFoundException('Artist not found');
      return {
        seeds: { trackIds: [], artistIds: [id], genreIds: a.genres.map((g) => g.genreId) },
        title: `${a.name} Radio`,
      };
    }
    if (type === 'album') {
      const al = await this.prisma.album.findUnique({
        where: { id },
        select: {
          title: true,
          artists: { select: { artistId: true } },
          tracks: { select: { id: true, genres: { select: { genreId: true } } } },
        },
      });
      if (!al) throw new NotFoundException('Album not found');
      return {
        seeds: {
          trackIds: al.tracks.map((t) => t.id),
          artistIds: al.artists.map((a) => a.artistId),
          genreIds: [...new Set(al.tracks.flatMap((t) => t.genres.map((g) => g.genreId)))],
        },
        title: `${al.title} Radio`,
      };
    }
    const g = await this.prisma.genre.findUnique({
      where: { slug: id },
      select: { id: true, name: true },
    });
    if (!g) throw new NotFoundException('Genre not found');
    return { seeds: { trackIds: [], artistIds: [], genreIds: [g.id] }, title: `${g.name} Radio` };
  }

  async recommend(seeds: Seeds, opts: RecommendOptions): Promise<TrackSummary[]> {
    const scores = new Map<string, number>();
    const add = (id: string, w: number) => scores.set(id, (scores.get(id) ?? 0) + w);
    const exclude = new Set([...(opts.exclude ?? []), ...seeds.trackIds]);

    const [coListen, sameArtist, genre, related] = await Promise.all([
      seeds.trackIds.length
        ? this.prisma.$queryRaw<{ id: string; n: number }[]>(Prisma.sql`
            SELECT h2.track_id AS id, COUNT(DISTINCT h2.user_id)::float8 AS n
            FROM listening_history h1
            JOIN listening_history h2 ON h2.user_id = h1.user_id AND h2.track_id <> h1.track_id
            WHERE h1.track_id = ANY(${seeds.trackIds}) AND h1.played_at > now() - interval '180 days'
            GROUP BY h2.track_id ORDER BY n DESC LIMIT 200`)
        : Promise.resolve([]),
      seeds.artistIds.length
        ? this.prisma.track.findMany({
            where: {
              streamKind: { not: 'NONE' },
              takenDownAt: null,
              artists: { some: { artistId: { in: seeds.artistIds } } },
            },
            orderBy: [{ popularity: 'desc' }, { id: 'asc' }],
            select: { id: true },
            take: 60,
          })
        : Promise.resolve([]),
      seeds.genreIds.length
        ? this.prisma.track.findMany({
            where: {
              streamKind: { not: 'NONE' },
              takenDownAt: null,
              genres: { some: { genreId: { in: seeds.genreIds } } },
            },
            orderBy: [{ popularity: 'desc' }, { id: 'asc' }],
            select: { id: true },
            take: 200,
          })
        : Promise.resolve([]),
      this.relatedArtistTracks(seeds.artistIds[0]),
    ]);

    const maxCo = Math.max(1, ...coListen.map((c) => c.n));
    for (const c of coListen) add(c.id, (W.coListen * c.n) / maxCo);
    for (const t of sameArtist) add(t.id, W.sameArtist);
    for (const t of related) add(t, W.relatedArtist);
    for (const t of genre) add(t.id, W.genre);
    for (const id of exclude) scores.delete(id);
    if (!scores.size) return [];

    const rows = await this.prisma.track.findMany({
      where: { id: { in: [...scores.keys()] }, streamKind: { not: 'NONE' }, takenDownAt: null },
      select: trackSelect,
    });
    const salt = opts.salt ?? '';
    const ranked = rows
      .map((r) => ({
        t: toTrack(r),
        s: (scores.get(r.id) ?? 0) + r.popularity / 200 + hash01(`${salt}:${r.id}`) * 0.6,
      }))
      .sort((a, b) => b.s - a.s || a.t.id.localeCompare(b.t.id))
      .map((x) => x.t);
    return diversify(ranked, opts.perArtist ?? 3, opts.limit);
  }

  /** Deezer related artists → their tracks in our catalog (imports top tracks if missing). */
  private async relatedArtistTracks(artistId: string | undefined): Promise<string[]> {
    if (!artistId) return [];
    const deezer = this.providers.get('deezer');
    if (!deezer) return [];
    return this.cache.wrap(`related-tracks:${artistId}`, 7 * 24 * 3600, async () => {
      const a = await this.prisma.artist.findUnique({
        where: { id: artistId },
        select: { deezerId: true },
      });
      if (!a?.deezerId) return [];
      try {
        const related = await deezer.getRelatedArtists(a.deezerId, 8);
        const deezerIds = related.map((r) => r.ids.deezer).filter((x): x is string => !!x);
        const known = await this.prisma.artist.findMany({
          where: { deezerId: { in: deezerIds } },
          select: { id: true },
        });
        if (known.length < 3) {
          const recs = await deezer.getRecommendations({ artistRef: a.deezerId }, 20);
          await this.importer.importTracks(recs);
        }
        const tracks = await this.prisma.track.findMany({
          where: {
            streamKind: { not: 'NONE' },
            takenDownAt: null,
            artists: { some: { artist: { deezerId: { in: deezerIds } } } },
          },
          orderBy: { popularity: 'desc' },
          select: { id: true },
          take: 60,
        });
        return tracks.map((t) => t.id);
      } catch {
        return [];
      }
    });
  }
}
