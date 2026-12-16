import { Injectable, Logger } from '@nestjs/common';
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  SearchResults,
  SearchSuggestion,
  TrackSummary,
} from '@sonara/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CatalogImporter } from '../catalog/catalog.importer.js';
import {
  albumSelect,
  artistSelect,
  inOrder,
  playlistSelect,
  toAlbum,
  toArtist,
  toPlaylist,
  toTrack,
  trackSelect,
} from '../catalog/catalog.mappers.js';
import { ProviderRegistry } from '../catalog/provider-registry.js';
import {
  escapeLike,
  normalizeQuery,
  type SearchOptions,
  type SearchService,
} from './search.types.js';

interface Hit {
  id: string;
  score: number;
}

/** Below this many local track hits, we ask providers and import what they find. */
const LIVE_IMPORT_THRESHOLD = 5;
const LIVE_IMPORT_TIMEOUT_MS = 4_000;
const TOP_RESULT_MIN_SCORE = 0.55;
/** Minimum word similarity for the typo-tolerant fallback. */
const LOOSE = 0.4;
/** Run the fallback when the fast path returns fewer rows than this. */
const FALLBACK_BELOW = 3;

@Injectable()
export class PgTrgmSearchService implements SearchService {
  private readonly logger = new Logger(PgTrgmSearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly providers: ProviderRegistry,
    private readonly importer: CatalogImporter,
  ) {}

  async search(query: string, opts: SearchOptions): Promise<SearchResults> {
    const q = query.trim();
    const all = opts.type === 'all';
    const per = all ? Math.min(opts.limit, 10) : opts.limit;
    const offset = all ? 0 : opts.offset;
    const want = (t: SearchOptions['type']) => all || opts.type === t;

    let trackHits = want('track') ? await this.trackHits(q, per, offset) : [];
    if (
      want('track') &&
      offset === 0 &&
      trackHits.length < LIVE_IMPORT_THRESHOLD &&
      (await this.liveImport(q))
    ) {
      trackHits = await this.trackHits(q, per, offset);
    }

    const [artistHits, albumHits, playlistHits, profiles, podcasts] = await Promise.all([
      want('artist') ? this.artistHits(q, per, offset) : [],
      want('album') ? this.albumHits(q, per, offset) : [],
      want('playlist') ? this.playlistHits(q, per, offset, opts.viewerId) : [],
      want('profile') ? this.profiles(q, per, offset) : [],
      want('podcast') ? this.podcasts(q, per, offset) : [],
    ]);

    const [tracks, artists, albums, playlists] = await Promise.all([
      this.loadTracks(trackHits),
      this.loadArtists(artistHits),
      this.loadAlbums(albumHits),
      this.loadPlaylists(playlistHits),
    ]);

    return {
      query: q,
      top: all
        ? this.pickTop(
            q,
            { trackHits, artistHits, albumHits, playlistHits },
            { tracks, artists, albums, playlists },
          )
        : null,
      tracks,
      artists,
      albums,
      playlists,
      profiles,
      podcasts,
    };
  }

  suggest(query: string): Promise<SearchSuggestion[]> {
    const q = query.trim();
    return this.cache.wrap(`suggest:${normalizeQuery(q)}`, 300, async () => {
      const [t, a, al] = await Promise.all([
        this.trackHits(q, 4, 0),
        this.artistHits(q, 3, 0),
        this.albumHits(q, 2, 0),
      ]);
      const [tracks, artists, albums] = await Promise.all([
        this.loadTracks(t),
        this.loadArtists(a),
        this.loadAlbums(al),
      ]);
      const items: (SearchSuggestion & { score: number })[] = [
        ...artists.map((x, i) => ({
          type: 'artist' as const,
          id: x.id,
          label: x.name,
          sublabel: 'Artist',
          imageUrl: x.imageUrl,
          score: a[i]?.score ?? 0,
        })),
        ...tracks.map((x, i) => ({
          type: 'track' as const,
          id: x.id,
          label: x.title,
          sublabel: x.artists.map((r) => r.name).join(', '),
          imageUrl: x.album?.imageUrl ?? null,
          score: t[i]?.score ?? 0,
        })),
        ...albums.map((x, i) => ({
          type: 'album' as const,
          id: x.id,
          label: x.title,
          sublabel: x.artists[0]?.name ?? 'Album',
          imageUrl: x.imageUrl,
          score: (al[i]?.score ?? 0) - 0.01,
        })),
      ];
      return items
        .sort((x, y) => y.score - x.score)
        .slice(0, 8)
        .map(({ score: _score, ...s }) => s);
    });
  }

  // ── Scoring queries ────────────────────────────────────────────────────────
  // word_similarity(q, text) handles partial typing ("bilie eil" → "Billie Eilish");
  // ILIKE covers exact substrings; both are served by the GIN trigram indexes.

  private trackHits(q: string, limit: number, offset: number): Promise<Hit[]> {
    const pat = `%${escapeLike(q)}%`;
    return this.withFallback(
      (loose) =>
        this.prisma.$queryRaw<Hit[]>(Prisma.sql`
        SELECT t.id,
          GREATEST(
            word_similarity(${q}, t.title),
            MAX(word_similarity(${q}, a.name)) * 0.85,
            MAX(word_similarity(${q}, t.title || ' ' || a.name)),
            CASE WHEN t.title ILIKE ${pat} THEN 0.6 ELSE 0 END
          )::float8 AS score
        FROM tracks t
        JOIN track_artists ta ON ta.track_id = t.id
        JOIN artists a ON a.id = ta.artist_id
        WHERE t.stream_kind <> 'NONE'
          AND (${q} <% t.title OR t.title ILIKE ${pat} OR ${q} <% a.name
               ${this.loose(loose, q, Prisma.sql`t.title`, Prisma.sql`a.name`, Prisma.sql`t.title || ' ' || a.name`)})
        GROUP BY t.id
        ORDER BY score DESC, t.popularity DESC, t.id
        LIMIT ${limit} OFFSET ${offset}`),
      limit,
      offset,
    );
  }

  private artistHits(q: string, limit: number, offset: number): Promise<Hit[]> {
    const pat = `%${escapeLike(q)}%`;
    return this.withFallback(
      (loose) =>
        this.prisma.$queryRaw<Hit[]>(Prisma.sql`
        SELECT a.id,
          GREATEST(similarity(a.name, ${q}), word_similarity(${q}, a.name),
                   CASE WHEN a.name ILIKE ${pat} THEN 0.6 ELSE 0 END)::float8 AS score
        FROM artists a
        WHERE ${q} <% a.name OR a.name ILIKE ${pat} ${this.loose(loose, q, Prisma.sql`a.name`)}
        ORDER BY score DESC, a.popularity DESC, a.follower_count DESC, a.id
        LIMIT ${limit} OFFSET ${offset}`),
      limit,
      offset,
    );
  }

  private albumHits(q: string, limit: number, offset: number): Promise<Hit[]> {
    const pat = `%${escapeLike(q)}%`;
    return this.withFallback(
      (loose) =>
        this.prisma.$queryRaw<Hit[]>(Prisma.sql`
        SELECT al.id,
          GREATEST(word_similarity(${q}, al.title),
                   MAX(word_similarity(${q}, al.title || ' ' || a.name)),
                   CASE WHEN al.title ILIKE ${pat} THEN 0.6 ELSE 0 END)::float8 AS score
        FROM albums al
        LEFT JOIN album_artists aa ON aa.album_id = al.id
        LEFT JOIN artists a ON a.id = aa.artist_id
        WHERE al.album_type <> 'SINGLE'
          AND (${q} <% al.title OR al.title ILIKE ${pat} ${this.loose(loose, q, Prisma.sql`al.title`)})
        GROUP BY al.id
        ORDER BY score DESC, al.popularity DESC, al.release_date DESC NULLS LAST, al.id
        LIMIT ${limit} OFFSET ${offset}`),
      limit,
      offset,
    );
  }

  private playlistHits(
    q: string,
    limit: number,
    offset: number,
    viewerId?: string,
  ): Promise<Hit[]> {
    const pat = `%${escapeLike(q)}%`;
    return this.withFallback(
      (loose) =>
        this.prisma.$queryRaw<Hit[]>(Prisma.sql`
        SELECT p.id,
          GREATEST(word_similarity(${q}, p.title), CASE WHEN p.title ILIKE ${pat} THEN 0.6 ELSE 0 END)::float8 AS score
        FROM playlists p
        WHERE (p.owner_id IS NULL OR p.is_public OR p.owner_id = ${viewerId ?? ''})
          AND (${q} <% p.title OR p.title ILIKE ${pat} ${this.loose(loose, q, Prisma.sql`p.title`)})
        ORDER BY score DESC, p.follower_count DESC, p.id
        LIMIT ${limit} OFFSET ${offset}`),
      limit,
      offset,
    );
  }

  private async profiles(q: string, limit: number, offset: number) {
    const pat = `%${escapeLike(q)}%`;
    const hits = await this.withFallback(
      (loose) =>
        this.prisma.$queryRaw<Hit[]>(Prisma.sql`
        SELECT p.user_id AS id,
          GREATEST(word_similarity(${q}, p.display_name), word_similarity(${q}, p.username))::float8 AS score
        FROM profiles p
        JOIN users u ON u.id = p.user_id AND u.disabled_at IS NULL
        WHERE NOT p.is_private
          AND (${q} <% p.display_name OR p.display_name ILIKE ${pat} OR p.username ILIKE ${pat}
               ${this.loose(loose, q, Prisma.sql`p.display_name`)})
        ORDER BY score DESC, p.user_id
        LIMIT ${limit} OFFSET ${offset}`),
      limit,
      offset,
    );
    const rows = await this.prisma.profile.findMany({
      where: { userId: { in: hits.map((h) => h.id) } },
      select: { userId: true, username: true, displayName: true, avatarUrl: true },
    });
    return inOrder(
      hits.map((h) => h.id),
      rows.map((r) => ({
        id: r.userId,
        username: r.username,
        displayName: r.displayName,
        avatarUrl: r.avatarUrl,
      })),
    );
  }

  private async podcasts(q: string, limit: number, offset: number) {
    const pat = `%${escapeLike(q)}%`;
    const hits = await this.withFallback(
      (loose) =>
        this.prisma.$queryRaw<Hit[]>(Prisma.sql`
        SELECT id, GREATEST(word_similarity(${q}, title), word_similarity(${q}, publisher))::float8 AS score
        FROM podcasts
        WHERE ${q} <% title OR title ILIKE ${pat} OR publisher ILIKE ${pat} ${this.loose(loose, q, Prisma.sql`title`)}
        ORDER BY score DESC, id
        LIMIT ${limit} OFFSET ${offset}`),
      limit,
      offset,
    );
    const rows = await this.prisma.podcast.findMany({
      where: { id: { in: hits.map((h) => h.id) } },
      select: {
        id: true,
        title: true,
        publisher: true,
        imageUrl: true,
        categories: true,
        explicit: true,
      },
    });
    return inOrder(
      hits.map((h) => h.id),
      rows,
    );
  }

  /**
   * Fast path first: `<%` (word similarity ≥ 0.6) and ILIKE, both served by the trigram GIN
   * indexes. Only when that finds few rows (typically a typo like "midnite citty") do we
   * re-run with an explicit looser threshold, which costs a scan but runs rarely.
   * No transactions or session settings — safe behind poolers and under load.
   */
  private async withFallback(
    run: (loose: boolean) => Promise<Hit[]>,
    limit: number,
    offset: number,
  ): Promise<Hit[]> {
    const fast = await run(false);
    if (fast.length >= Math.min(limit, FALLBACK_BELOW) || offset > 0) return fast;
    return run(true);
  }

  /** `OR word_similarity(q, col) >= LOOSE` for each column, only in the fallback pass. */
  private loose(on: boolean, q: string, ...cols: Prisma.Sql[]): Prisma.Sql {
    if (!on) return Prisma.empty;
    return Prisma.join(
      cols.map((c) => Prisma.sql` OR word_similarity(${q}, ${c}) >= ${LOOSE}`),
      '',
    );
  }

  // ── Hydration ──────────────────────────────────────────────────────────────

  private async loadTracks(hits: Hit[]): Promise<TrackSummary[]> {
    if (!hits.length) return [];
    const ids = hits.map((h) => h.id);
    return inOrder(
      ids,
      await this.prisma.track.findMany({ where: { id: { in: ids } }, select: trackSelect }),
    ).map(toTrack);
  }
  private async loadArtists(hits: Hit[]): Promise<ArtistSummary[]> {
    if (!hits.length) return [];
    const ids = hits.map((h) => h.id);
    return inOrder(
      ids,
      await this.prisma.artist.findMany({ where: { id: { in: ids } }, select: artistSelect }),
    ).map(toArtist);
  }
  private async loadAlbums(hits: Hit[]): Promise<AlbumSummary[]> {
    if (!hits.length) return [];
    const ids = hits.map((h) => h.id);
    return inOrder(
      ids,
      await this.prisma.album.findMany({ where: { id: { in: ids } }, select: albumSelect }),
    ).map(toAlbum);
  }
  private async loadPlaylists(hits: Hit[]): Promise<PlaylistSummary[]> {
    if (!hits.length) return [];
    const ids = hits.map((h) => h.id);
    return inOrder(
      ids,
      await this.prisma.playlist.findMany({ where: { id: { in: ids } }, select: playlistSelect }),
    ).map(toPlaylist);
  }

  private pickTop(
    q: string,
    hits: { trackHits: Hit[]; artistHits: Hit[]; albumHits: Hit[]; playlistHits: Hit[] },
    items: {
      tracks: TrackSummary[];
      artists: ArtistSummary[];
      albums: AlbumSummary[];
      playlists: PlaylistSummary[];
    },
  ): SearchResults['top'] {
    // Ties favour artists, then tracks — the most useful landing spots.
    const candidates = [
      {
        type: 'artist' as const,
        score: (hits.artistHits[0]?.score ?? 0) + 0.02,
        item: items.artists[0],
      },
      {
        type: 'track' as const,
        score: (hits.trackHits[0]?.score ?? 0) + 0.01,
        item: items.tracks[0],
      },
      { type: 'album' as const, score: hits.albumHits[0]?.score ?? 0, item: items.albums[0] },
      {
        type: 'playlist' as const,
        score: (hits.playlistHits[0]?.score ?? 0) - 0.01,
        item: items.playlists[0],
      },
    ].filter((c) => c.item && c.score >= TOP_RESULT_MIN_SCORE);
    const best = candidates.sort((a, b) => b.score - a.score)[0];
    if (!best?.item || !q) return null;
    return { type: best.type, item: best.item };
  }

  /**
   * Thin local results → ask streaming providers (Audius, Jamendo, Deezer), import the
   * results into Postgres, and search again. Runs at most once per query per day, and
   * gives up after a few seconds so search stays fast.
   */
  private async liveImport(q: string): Promise<boolean> {
    if (q.length < 2) return false;
    const key = `search:imported:${normalizeQuery(q)}`;
    if (await this.cache.get<boolean>(key)) return false;
    await this.cache.set(key, true, 24 * 3600);
    const sources = (['audius', 'jamendo', 'deezer'] as const)
      .map((k) => this.providers.get(k))
      .filter((p) => !!p);
    if (!sources.length) return false;
    const work = (async () => {
      const results = await Promise.allSettled(sources.map((p) => p.search(q, 10)));
      const found = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      if (!found.length) return false;
      await this.importer.importTracks(found);
      return true;
    })();
    work.catch((e: unknown) =>
      this.logger.warn(`Live search import failed for "${q}": ${(e as Error).message}`),
    );
    return Promise.race([
      work.catch(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), LIVE_IMPORT_TIMEOUT_MS)),
    ]);
  }
}
