import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  GenreDetail,
  GenreSummary,
  PlaylistDetail,
  TrackSummary,
} from '@sonara/shared';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CatalogImporter } from './catalog.importer.js';
import {
  albumSelect,
  artistSelect,
  genreSelect,
  inOrder,
  playlistSelect,
  playlistVisibleTo,
  toAlbum,
  toArtist,
  toGenre,
  toPlaylist,
  toTrack,
  trackSelect,
} from './catalog.mappers.js';
import { ProviderRegistry } from './provider-registry.js';
import { SpotifyProvider } from './providers/adapters.js';

const PLAYABLE = { streamKind: { not: 'NONE' as const }, takenDownAt: null };
const GLOBAL_CHART = 'chart:global:top-50';
const CHART_MAX_AGE_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly providers: ProviderRegistry,
    private readonly importer: CatalogImporter,
  ) {}

  genres(): Promise<GenreSummary[]> {
    return this.cache.wrap('genres', 3600, async () =>
      (await this.prisma.genre.findMany({ orderBy: { position: 'asc' }, select: genreSelect })).map(
        toGenre,
      ),
    );
  }

  async genre(slug: string): Promise<GenreDetail> {
    const detail = await this.cache.wrap(`genre:${slug}`, 600, async () => {
      const g = await this.prisma.genre.findUnique({
        where: { slug },
        select: { id: true, ...genreSelect },
      });
      if (!g) return null;
      const [playlists, tracks, artists, albums] = await Promise.all([
        this.prisma.playlist.findMany({
          where: { genreId: g.id, ownerId: null },
          select: playlistSelect,
          take: 12,
        }),
        this.prisma.track.findMany({
          where: { ...PLAYABLE, genres: { some: { genreId: g.id } } },
          orderBy: [{ popularity: 'desc' }, { id: 'asc' }],
          select: trackSelect,
          take: 20,
        }),
        this.prisma.artist.findMany({
          where: { genres: { some: { genreId: g.id } } },
          orderBy: [{ popularity: 'desc' }, { followerCount: 'desc' }, { id: 'asc' }],
          select: artistSelect,
          take: 12,
        }),
        this.prisma.album.findMany({
          where: {
            tracks: { some: { genres: { some: { genreId: g.id } } } },
            releaseDate: { not: null, lte: new Date() },
          },
          orderBy: [{ releaseDate: 'desc' }, { id: 'asc' }],
          select: albumSelect,
          take: 12,
        }),
      ]);
      return {
        ...toGenre(g),
        playlists: playlists.map(toPlaylist),
        topTracks: tracks.map(toTrack),
        artists: artists.map(toArtist),
        newReleases: albums.map(toAlbum),
      } satisfies GenreDetail;
    });
    if (!detail) throw new NotFoundException('Genre not found');
    return detail;
  }

  async track(id: string): Promise<TrackSummary> {
    const t = await this.prisma.track.findUnique({ where: { id }, select: trackSelect });
    if (!t) throw new NotFoundException('Track not found');
    return toTrack(t);
  }

  async tracks(ids: string[]): Promise<TrackSummary[]> {
    const rows = await this.prisma.track.findMany({
      where: { id: { in: ids } },
      select: trackSelect,
    });
    return inOrder(ids, rows).map(toTrack);
  }

  async album(id: string): Promise<AlbumDetail> {
    const detail = await this.cache.wrap(`album:${id}`, 600, async () => {
      const a = await this.prisma.album.findUnique({
        where: { id },
        select: {
          ...albumSelect,
          label: true,
          tracks: {
            orderBy: [{ discNumber: 'asc' }, { trackNumber: 'asc' }, { title: 'asc' }],
            select: trackSelect,
          },
        },
      });
      if (!a) return null;
      const mainArtist = a.artists[0]?.artist.id;
      const more = mainArtist
        ? await this.prisma.album.findMany({
            where: { id: { not: id }, artists: { some: { artistId: mainArtist } } },
            orderBy: [{ releaseDate: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
            select: albumSelect,
            take: 10,
          })
        : [];
      const tracks = a.tracks.map(toTrack);
      return {
        ...toAlbum(a),
        label: a.label,
        tracks,
        totalDurationMs: tracks.reduce((s, t) => s + t.durationMs, 0),
        moreByArtist: more.map(toAlbum),
      } satisfies AlbumDetail;
    });
    if (!detail) throw new NotFoundException('Album not found');
    return detail;
  }

  async artist(id: string): Promise<ArtistDetail> {
    const exists = await this.prisma.artist.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundException('Artist not found');
    await this.enrichArtist(id);
    return this.cache.wrap(`artist:${id}`, 600, () => this.loadArtist(id));
  }

  private async loadArtist(id: string): Promise<ArtistDetail> {
    const a = await this.prisma.artist.findUniqueOrThrow({
      where: { id },
      select: {
        ...artistSelect,
        bio: true,
        popularity: true,
        genres: { select: { genre: { select: genreSelect } } },
      },
    });
    const genreIds = await this.prisma.artistGenre.findMany({
      where: { artistId: id },
      select: { genreId: true },
    });
    const [top, albums, related, appearsOn] = await Promise.all([
      this.prisma.track.findMany({
        where: { ...PLAYABLE, artists: { some: { artistId: id } } },
        orderBy: [{ popularity: 'desc' }, { id: 'asc' }],
        select: trackSelect,
        take: 10,
      }),
      this.prisma.album.findMany({
        where: { artists: { some: { artistId: id } } },
        orderBy: [{ releaseDate: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
        select: albumSelect,
        take: 50,
      }),
      genreIds.length
        ? this.prisma.artist.findMany({
            where: {
              id: { not: id },
              genres: { some: { genreId: { in: genreIds.map((g) => g.genreId) } } },
            },
            orderBy: [{ popularity: 'desc' }, { id: 'asc' }],
            select: artistSelect,
            take: 12,
          })
        : Promise.resolve([]),
      this.prisma.playlist.findMany({
        where: {
          ...playlistVisibleTo(undefined),
          isPublic: true,
          tracks: { some: { track: { artists: { some: { artistId: id } } } } },
        },
        select: playlistSelect,
        take: 10,
      }),
    ]);
    const mapped = albums.map(toAlbum);
    return {
      ...toArtist(a),
      bio: a.bio,
      popularity: a.popularity,
      genres: a.genres.map((g) => toGenre(g.genre)),
      topTracks: top.map(toTrack),
      albums: mapped.filter((x) => x.albumType === 'ALBUM' || x.albumType === 'COMPILATION'),
      singles: mapped.filter((x) => x.albumType === 'SINGLE' || x.albumType === 'EP'),
      related: related.map(toArtist),
      appearsOn: appearsOn.map(toPlaylist),
    };
  }

  /**
   * Fills thin artist pages from providers, at most once a week per artist:
   * Deezer top tracks (imported as playable previews) and Spotify followers/popularity/image.
   */
  private async enrichArtist(id: string): Promise<void> {
    const key = `enriched:artist:${id}`;
    if (await this.cache.get<boolean>(key)) return;
    await this.cache.set(key, true, 7 * 24 * 3600);
    try {
      const a = await this.prisma.artist.findUniqueOrThrow({
        where: { id },
        select: {
          name: true,
          deezerId: true,
          spotifyId: true,
          imageUrl: true,
          _count: { select: { tracks: true } },
        },
      });
      const deezer = this.providers.get('deezer');
      if (deezer && a.deezerId && a._count.tracks < 5) {
        const info = await deezer.getArtist(a.deezerId);
        if (info) {
          await this.importer.importTracks(info.topTracks);
          if (info.followers)
            await this.prisma.artist.update({
              where: { id },
              data: { followerCount: info.followers },
            });
        }
      }
      const spotify = this.providers.get('spotify');
      if (spotify instanceof SpotifyProvider) {
        const sp = a.spotifyId
          ? await spotify.getArtist(a.spotifyId)
          : await spotify.findArtist(a.name);
        const spotifyId = sp?.artist.ids.spotify;
        const taken =
          spotifyId && !a.spotifyId
            ? await this.prisma.artist.findUnique({ where: { spotifyId }, select: { id: true } })
            : null;
        if (sp) {
          await this.prisma.artist.update({
            where: { id },
            data: {
              ...(spotifyId && !a.spotifyId && !taken ? { spotifyId } : {}),
              ...(sp.followers != null ? { followerCount: sp.followers } : {}),
              ...(sp.popularity != null ? { popularity: sp.popularity } : {}),
              ...(!a.imageUrl && sp.artist.imageUrl ? { imageUrl: sp.artist.imageUrl } : {}),
            },
          });
        }
      }
      await this.cache.del(`artist:${id}`);
    } catch (e) {
      this.logger.warn(`Artist enrichment failed for ${id}: ${(e as Error).message}`);
    }
  }

  async playlist(id: string, viewerId: string | undefined): Promise<PlaylistDetail> {
    const p = await this.prisma.playlist.findFirst({
      where: { id, ...playlistVisibleTo(viewerId) },
      select: {
        ...playlistSelect,
        ownerId: true,
        isCollaborative: true,
        followerCount: true,
        genre: { select: genreSelect },
        tracks: {
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
          take: 1000,
          select: {
            id: true,
            addedAt: true,
            addedBy: { select: { id: true, profile: { select: { displayName: true } } } },
            track: { select: trackSelect },
          },
        },
      },
    });
    if (!p) throw new NotFoundException('Playlist not found');
    const items = p.tracks.map((i) => ({
      itemId: i.id,
      addedAt: i.addedAt.toISOString(),
      addedBy: i.addedBy
        ? { id: i.addedBy.id, displayName: i.addedBy.profile?.displayName ?? 'Someone' }
        : null,
      track: toTrack(i.track),
    }));
    return {
      ...toPlaylist(p),
      isCollaborative: p.isCollaborative,
      followerCount: p.followerCount,
      genre: p.genre ? toGenre(p.genre) : null,
      items,
      totalDurationMs: items.reduce((s, i) => s + i.track.durationMs, 0),
      editable:
        !!viewerId &&
        p.kind === 'USER' &&
        (p.ownerId === viewerId || (p.isCollaborative && p.isPublic)),
    };
  }

  /** Global Top 50 (from Deezer's chart, refreshed daily in the background). */
  async charts(): Promise<{ global: PlaylistDetail | null; genres: PlaylistDetail[] }> {
    void this.refreshGlobalChart();
    const chart = await this.prisma.playlist.findUnique({
      where: { systemKey: GLOBAL_CHART },
      select: { id: true },
    });
    return { global: chart ? await this.playlist(chart.id, undefined) : null, genres: [] };
  }

  private chartRefresh: Promise<void> | null = null;
  private refreshGlobalChart(): Promise<void> {
    this.chartRefresh ??= (async () => {
      try {
        const current = await this.prisma.playlist.findUnique({
          where: { systemKey: GLOBAL_CHART },
          select: { updatedAt: true },
        });
        if (current && Date.now() - current.updatedAt.getTime() < CHART_MAX_AGE_MS) return;
        const deezer = this.providers.get('deezer');
        if (!deezer) return;
        await this.importer.replaceChart(
          GLOBAL_CHART,
          'Top 50 — Global',
          'The most played tracks right now.',
          await deezer.getCharts(50),
        );
      } catch (e) {
        this.logger.warn(`Chart refresh failed: ${(e as Error).message}`);
      } finally {
        this.chartRefresh = null;
      }
    })();
    return this.chartRefresh;
  }

  newReleases(limit = 30): Promise<AlbumSummary[]> {
    return this.cache.wrap(`new-releases:${limit}`, 1800, async () =>
      (
        await this.prisma.album.findMany({
          where: { releaseDate: { not: null, lte: new Date() }, tracks: { some: PLAYABLE } },
          orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
          select: albumSelect,
          take: limit,
        })
      ).map(toAlbum),
    );
  }
}
