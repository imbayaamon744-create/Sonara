import { Injectable, Logger } from '@nestjs/common';
import type { HomeItem, HomeResponse, HomeSection, PlaylistSummary } from '@sonara/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  albumSelect,
  artistSelect,
  genreSelect,
  playlistSelect,
  toAlbum,
  toArtist,
  toGenre,
  toPlaylist,
} from '../catalog/catalog.mappers.js';
import { upsertSystemPlaylist } from '../catalog/catalog.persist.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { RadioService } from '../catalog/radio.service.js';

const MIX_SIZE = 50;
const DISCOVER_SIZE = 30;
const MAX_DAILY_MIXES = 4;

const today = () => new Date().toISOString().slice(0, 10);
/** ISO-ish week key, so Discover Weekly changes once a week. */
const weekKey = () => {
  const d = new Date();
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return `${d.getUTCFullYear()}-w${Math.ceil(((d.getTime() - start) / 86_400_000 + 1) / 7)}`;
};

@Injectable()
export class HomeService {
  private readonly logger = new Logger(HomeService.name);
  /** One mix build per user at a time. */
  private readonly building = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly radio: RadioService,
    private readonly catalog: CatalogService,
  ) {}

  async home(userId: string): Promise<HomeResponse> {
    await this.ensureMixes(userId);
    const [mixes, recent, charts, essentials, newReleases, artists, genres] = await Promise.all([
      this.prisma.playlist.findMany({
        where: { ownerId: userId, kind: 'MIX' },
        orderBy: { systemKey: 'asc' },
        select: playlistSelect,
      }),
      this.recentContexts(userId, 10),
      this.prisma.playlist.findMany({
        where: { kind: 'CHART', ownerId: null },
        orderBy: { followerCount: 'desc' },
        take: 10,
        select: playlistSelect,
      }),
      this.prisma.playlist.findMany({
        where: { kind: 'EDITORIAL', ownerId: null },
        orderBy: [{ followerCount: 'desc' }, { title: 'asc' }],
        take: 12,
        select: playlistSelect,
      }),
      this.catalog.newReleases(),
      this.favouriteArtists(userId, 10),
      this.prisma.genre.findMany({ orderBy: { name: 'asc' }, select: genreSelect }),
    ]);

    const playlist = (p: PlaylistSummary): HomeItem => ({ type: 'playlist', playlist: p });
    const mixItems = mixes.map((m) => playlist(toPlaylist(m)));
    const sections: HomeSection[] = [
      { id: 'made-for-you', title: 'Made for you', subtitle: 'Fresh every day', items: mixItems },
      { id: 'recent', title: 'Recently played', items: recent },
      { id: 'charts', title: 'Top charts', items: charts.map((c) => playlist(toPlaylist(c))) },
      {
        id: 'new-releases',
        title: 'New releases',
        items: newReleases.slice(0, 12).map((a) => ({ type: 'album' as const, album: a })),
      },
      { id: 'artists', title: 'Your favourite artists', items: artists },
      {
        id: 'popular-playlists',
        title: 'Popular playlists',
        items: essentials.map((p) => playlist(toPlaylist(p))),
      },
      {
        id: 'genres',
        title: 'Genres & moods',
        items: genres.map((g) => ({ type: 'genre' as const, genre: toGenre(g) })),
      },
    ];
    // Quick picks: what you played recently, topped up with your mixes.
    const quickPicks = [...recent, ...mixItems]
      .filter((item, i, all) => all.findIndex((x) => key(x) === key(item)) === i)
      .slice(0, 8);
    return { quickPicks, sections: sections.filter((s) => s.items.length > 0) };
  }

  /** Albums / playlists / artists the user played from, most recent first. */
  private async recentContexts(userId: string, limit: number): Promise<HomeItem[]> {
    const rows = await this.prisma.listeningHistory.findMany({
      where: { userId },
      orderBy: { playedAt: 'desc' },
      take: 200,
      select: { contextType: true, contextId: true, track: { select: { albumId: true } } },
    });
    const wanted: { type: 'album' | 'playlist' | 'artist'; id: string }[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const t = r.contextType;
      const ctx: { type: 'album' | 'playlist' | 'artist'; id: string | null } =
        t === 'playlist' || t === 'artist' || t === 'album'
          ? { type: t, id: r.contextId }
          : { type: 'album', id: r.track.albumId };
      if (!ctx.id || seen.has(`${ctx.type}:${ctx.id}`)) continue;
      seen.add(`${ctx.type}:${ctx.id}`);
      wanted.push({ type: ctx.type, id: ctx.id });
      if (wanted.length >= limit) break;
    }
    const ids = (t: string) => wanted.filter((w) => w.type === t).map((w) => w.id);
    const [albums, playlists, artists] = await Promise.all([
      this.prisma.album.findMany({ where: { id: { in: ids('album') } }, select: albumSelect }),
      this.prisma.playlist.findMany({
        where: {
          id: { in: ids('playlist') },
          OR: [{ ownerId: null }, { isPublic: true }, { ownerId: userId }],
        },
        select: playlistSelect,
      }),
      this.prisma.artist.findMany({ where: { id: { in: ids('artist') } }, select: artistSelect }),
    ]);
    const byKey = new Map<string, HomeItem>([
      ...albums.map((a) => [`album:${a.id}`, { type: 'album', album: toAlbum(a) }] as const),
      ...playlists.map(
        (p) => [`playlist:${p.id}`, { type: 'playlist', playlist: toPlaylist(p) }] as const,
      ),
      ...artists.map((a) => [`artist:${a.id}`, { type: 'artist', artist: toArtist(a) }] as const),
    ]);
    return wanted.map((w) => byKey.get(`${w.type}:${w.id}`)).filter((x): x is HomeItem => !!x);
  }

  /** Followed artists first, then the most-played ones. */
  private async favouriteArtists(userId: string, limit: number): Promise<HomeItem[]> {
    const followed = await this.prisma.artistFollow.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { artist: { select: artistSelect } },
    });
    const played = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT ta.artist_id AS id
      FROM listening_history h
      JOIN track_artists ta ON ta.track_id = h.track_id AND ta.position = 0
      WHERE h.user_id = ${userId} AND h.played_at > now() - interval '90 days'
      GROUP BY ta.artist_id ORDER BY COUNT(*) DESC LIMIT ${limit}`;
    const have = new Set(followed.map((f) => f.artist.id));
    const extra = played.map((p) => p.id).filter((id) => !have.has(id));
    const more = extra.length
      ? await this.prisma.artist.findMany({ where: { id: { in: extra } }, select: artistSelect })
      : [];
    const moreById = new Map(more.map((a) => [a.id, a]));
    return [
      ...followed.map((f) => f.artist),
      ...extra.map((id) => moreById.get(id)).filter((a): a is NonNullable<typeof a> => !!a),
    ]
      .slice(0, limit)
      .map((a) => ({ type: 'artist' as const, artist: toArtist(a) }));
  }

  // ── Personal mixes ───────────────────────────────────────────────────────────────

  /** (Re)builds today's Daily Mixes and this week's Discover Weekly when they're stale. */
  async ensureMixes(userId: string): Promise<void> {
    const marker = await this.prisma.playlist.findUnique({
      where: { systemKey: `mix:${userId}:daily-1` },
      select: { description: true, updatedAt: true },
    });
    const fresh = marker && marker.updatedAt.toISOString().slice(0, 10) === today();
    if (fresh) return;
    let job = this.building.get(userId);
    if (!job) {
      job = this.buildMixes(userId)
        .catch((e: unknown) => this.logger.warn(`mix build failed for ${userId}: ${String(e)}`))
        .finally(() => this.building.delete(userId));
      this.building.set(userId, job);
    }
    // First visit: wait so the home page isn't empty. Later: refresh in the background.
    if (!marker) await job;
  }

  private async buildMixes(userId: string): Promise<void> {
    const day = today();
    // Genre clusters from the last 90 days of listening.
    const clusters = await this.prisma.$queryRaw<
      { genre_id: string; name: string; plays: number }[]
    >`
      SELECT tg.genre_id, g.name, COUNT(*)::int AS plays
      FROM listening_history h
      JOIN track_genres tg ON tg.track_id = h.track_id
      JOIN genres g ON g.id = tg.genre_id
      WHERE h.user_id = ${userId} AND h.played_at > now() - interval '90 days'
      GROUP BY tg.genre_id, g.name ORDER BY plays DESC LIMIT ${MAX_DAILY_MIXES}`;
    let seedsList: { genreId: string; name: string; trackIds: string[]; artistIds: string[] }[];
    if (clusters.length > 0) {
      seedsList = await Promise.all(
        clusters.map(async (c) => {
          const top = await this.prisma.$queryRaw<{ track_id: string; artist_id: string }[]>`
            SELECT h.track_id, ta.artist_id
            FROM listening_history h
            JOIN track_genres tg ON tg.track_id = h.track_id AND tg.genre_id = ${c.genre_id}
            JOIN track_artists ta ON ta.track_id = h.track_id AND ta.position = 0
            WHERE h.user_id = ${userId}
            GROUP BY h.track_id, ta.artist_id ORDER BY COUNT(*) DESC LIMIT 5`;
          return {
            genreId: c.genre_id,
            name: c.name,
            trackIds: top.map((t) => t.track_id),
            artistIds: [...new Set(top.map((t) => t.artist_id))],
          };
        }),
      );
    } else {
      // New listener: start from the most popular genres.
      const popular = await this.prisma.$queryRaw<{ genre_id: string; name: string }[]>`
        SELECT tg.genre_id, g.name
        FROM track_genres tg JOIN tracks t ON t.id = tg.track_id JOIN genres g ON g.id = tg.genre_id
        WHERE t.stream_kind <> 'NONE'
        GROUP BY tg.genre_id, g.name ORDER BY SUM(t.popularity) DESC LIMIT 3`;
      seedsList = popular.map((p) => ({
        genreId: p.genre_id,
        name: p.name,
        trackIds: [],
        artistIds: [],
      }));
    }

    const heard = (
      await this.prisma.listeningHistory.findMany({
        where: { userId },
        select: { trackId: true },
        distinct: ['trackId'],
        take: 2000,
      })
    ).map((h) => h.trackId);

    let n = 0;
    for (const seeds of seedsList) {
      const tracks = await this.radio.recommend(
        { trackIds: seeds.trackIds, artistIds: seeds.artistIds, genreIds: [seeds.genreId] },
        { limit: MIX_SIZE, perArtist: 4, salt: `${userId}:${day}:${seeds.genreId}` },
      );
      // A mix should mix familiar favourites back in.
      const ids = [...new Set([...seeds.trackIds, ...tracks.map((t) => t.id)])].slice(0, MIX_SIZE);
      if (ids.length < 5) continue;
      n++;
      await upsertSystemPlaylist(this.prisma, {
        systemKey: `mix:${userId}:daily-${n}`,
        kind: 'MIX',
        ownerId: userId,
        title: `Daily Mix ${n}`,
        description: `${seeds.name} and more, picked for you`,
        trackIds: ids,
        imageUrl: tracks.find((t) => t.album?.imageUrl)?.album?.imageUrl ?? null,
      });
    }
    // Drop mixes that no longer have a cluster.
    await this.prisma.playlist.deleteMany({
      where: {
        ownerId: userId,
        kind: 'MIX',
        systemKey: {
          startsWith: `mix:${userId}:daily-`,
          notIn: Array.from({ length: n }, (_, i) => `mix:${userId}:daily-${i + 1}`),
        },
      },
    });

    // Discover Weekly: only things you haven't heard yet.
    const week = weekKey();
    const discoverKey = `mix:${userId}:discover-weekly`;
    const existing = await this.prisma.playlist.findUnique({
      where: { systemKey: discoverKey },
      select: { description: true },
    });
    if (existing?.description?.endsWith(`(${week})`)) return;
    const allSeeds = seedsList.flatMap((s) => s.trackIds);
    const discover = await this.radio.recommend(
      {
        trackIds: allSeeds,
        artistIds: seedsList.flatMap((s) => s.artistIds),
        genreIds: seedsList.map((s) => s.genreId),
      },
      { limit: DISCOVER_SIZE, exclude: heard, perArtist: 2, salt: `${userId}:${week}` },
    );
    if (discover.length >= 5) {
      await upsertSystemPlaylist(this.prisma, {
        systemKey: discoverKey,
        kind: 'MIX',
        ownerId: userId,
        title: 'Discover Weekly',
        description: `New-to-you music, refreshed every Monday (${week})`,
        trackIds: discover.map((t) => t.id),
        imageUrl: discover.find((t) => t.album?.imageUrl)?.album?.imageUrl ?? null,
      });
    }
  }
}

const key = (i: HomeItem): string =>
  i.type === 'album'
    ? `album:${i.album.id}`
    : i.type === 'playlist'
      ? `playlist:${i.playlist.id}`
      : i.type === 'artist'
        ? `artist:${i.artist.id}`
        : `genre:${i.genre.slug}`;
