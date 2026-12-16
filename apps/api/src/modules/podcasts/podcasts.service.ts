import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  EpisodeDetail,
  EpisodeProgressInput,
  EpisodeSummary,
  EpisodeWithPodcast,
  PodcastBrowseResponse,
  PodcastDetail,
  PodcastDirectoryResult,
  PodcastSummary,
  StreamResponse,
} from '@sonara/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { lookupDirectory, searchDirectory, type DirectoryPodcast } from './apple-directory.js';
import { importPodcastFeed } from './podcast-import.js';
import { notesExcerpt } from './rss.js';

/** Feeds are re-read at most this often (on view). */
const REFRESH_AFTER_MS = 6 * 3600_000;
/** An episode counts as finished this close to its end. */
const COMPLETE_SLACK_MS = 30_000;

export const podcastSelect = {
  id: true,
  title: true,
  publisher: true,
  imageUrl: true,
  categories: true,
  explicit: true,
} satisfies Prisma.PodcastSelect;
type PodcastRow = Prisma.PodcastGetPayload<{ select: typeof podcastSelect }>;

const episodeSelect = {
  id: true,
  podcastId: true,
  title: true,
  description: true,
  durationMs: true,
  imageUrl: true,
  publishedAt: true,
  explicit: true,
} satisfies Prisma.EpisodeSelect;
type EpisodeRow = Prisma.EpisodeGetPayload<{ select: typeof episodeSelect }>;

export const toPodcast = (p: PodcastRow): PodcastSummary => ({
  id: p.id,
  title: p.title,
  publisher: p.publisher,
  imageUrl: p.imageUrl,
  categories: p.categories,
  explicit: p.explicit,
});

@Injectable()
export class PodcastsService {
  private readonly logger = new Logger(PodcastsService.name);
  private readonly refreshing = new Map<string, Promise<void>>();
  /** Replaceable in tests. */
  fetchImpl: typeof fetch = (...args) => fetch(...args);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  // ── Import / refresh ─────────────────────────────────────────────────────────

  importFeed(rssUrl: string, hint?: Partial<DirectoryPodcast>): Promise<string> {
    return importPodcastFeed(this.prisma, rssUrl, hint, this.fetchImpl);
  }

  private refresh(id: string, rssUrl: string): Promise<void> {
    const pending = this.refreshing.get(id);
    if (pending) return pending;
    const p = this.importFeed(rssUrl)
      .then(() => undefined)
      .catch((e: unknown) => {
        this.logger.warn(`Feed refresh failed for ${id}: ${(e as Error).message}`);
        // Don't hammer a broken feed on every view.
        return this.prisma.podcast
          .update({ where: { id }, data: { lastFetchedAt: new Date() } })
          .then(() => undefined);
      })
      .finally(() => this.refreshing.delete(id));
    this.refreshing.set(id, p);
    return p;
  }

  // ── Directory ────────────────────────────────────────────────────────────────

  async discover(term: string): Promise<PodcastDirectoryResult[]> {
    const results = await this.cache.wrap(`pod-dir:${term.toLowerCase()}`, 3600, () =>
      searchDirectory(term, 20, this.fetchImpl).catch(() => [] as DirectoryPodcast[]),
    );
    const known = await this.prisma.podcast.findMany({
      where: { rssUrl: { in: results.map((r) => r.feedUrl) } },
      select: { id: true, rssUrl: true },
    });
    const byFeed = new Map(known.map((k) => [k.rssUrl, k.id]));
    return results.map((r) => ({
      itunesId: r.itunesId,
      title: r.title,
      publisher: r.publisher,
      imageUrl: r.imageUrl,
      podcastId: byFeed.get(r.feedUrl) ?? null,
    }));
  }

  /** Adds a directory show to Sonara (by Apple id — clients never pass feed URLs). */
  async importFromDirectory(itunesId: number): Promise<{ id: string }> {
    const [hit] = await lookupDirectory([itunesId], this.fetchImpl);
    if (!hit) throw new NotFoundException('Podcast not found in the directory');
    const existing = await this.prisma.podcast.findUnique({
      where: { rssUrl: hit.feedUrl },
      select: { id: true },
    });
    if (existing) return existing;
    try {
      return { id: await this.importFeed(hit.feedUrl, hit) };
    } catch (e) {
      this.logger.warn(`Import failed for ${itunesId}: ${(e as Error).message}`);
      throw new NotFoundException({
        code: 'FEED_UNAVAILABLE',
        message: 'That show’s feed couldn’t be read right now.',
      });
    }
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  private async progressFor(
    userId: string,
    episodeIds: string[],
  ): Promise<Map<string, { positionMs: number; completed: boolean }>> {
    if (!episodeIds.length) return new Map();
    const rows = await this.prisma.episodeProgress.findMany({
      where: { userId, episodeId: { in: episodeIds } },
      select: { episodeId: true, positionMs: true, completed: true },
    });
    return new Map(
      rows.map((r) => [r.episodeId, { positionMs: r.positionMs, completed: r.completed }]),
    );
  }

  private toEpisode(
    e: EpisodeRow,
    progress: Map<string, { positionMs: number; completed: boolean }>,
  ): EpisodeSummary {
    return {
      id: e.id,
      podcastId: e.podcastId,
      title: e.title,
      summary: notesExcerpt(e.description),
      durationMs: e.durationMs,
      imageUrl: e.imageUrl,
      publishedAt: e.publishedAt?.toISOString() ?? null,
      explicit: e.explicit,
      progress: progress.get(e.id) ?? null,
    };
  }

  private async withPodcasts(
    userId: string,
    rows: (EpisodeRow & { podcast: PodcastRow })[],
  ): Promise<EpisodeWithPodcast[]> {
    const progress = await this.progressFor(
      userId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => ({
      ...this.toEpisode(r, progress),
      imageUrl: r.imageUrl ?? r.podcast.imageUrl,
      podcast: toPodcast(r.podcast),
    }));
  }

  async browse(userId: string): Promise<PodcastBrowseResponse> {
    const [subs, inProgress, all] = await Promise.all([
      this.prisma.podcastSubscription.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { podcast: { select: podcastSelect } },
      }),
      this.prisma.episodeProgress.findMany({
        where: { userId, completed: false, positionMs: { gt: 0 } },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: { episode: { select: { ...episodeSelect, podcast: { select: podcastSelect } } } },
      }),
      this.prisma.podcast.findMany({
        orderBy: [{ subscribers: { _count: 'desc' } }, { title: 'asc' }],
        take: 300,
        select: podcastSelect,
      }),
    ]);
    const subIds = subs.map((s) => s.podcast.id);
    const latest = subIds.length
      ? await this.prisma.episode.findMany({
          where: {
            podcastId: { in: subIds },
            publishedAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
          },
          orderBy: { publishedAt: 'desc' },
          take: 20,
          select: { ...episodeSelect, podcast: { select: podcastSelect } },
        })
      : [];

    const groups = new Map<string, PodcastRow[]>();
    for (const p of all) {
      const cat = p.categories[0] ?? 'Other';
      const g = groups.get(cat) ?? [];
      g.push(p);
      groups.set(cat, g);
    }
    // Biggest categories first; small catalogs still show every category they have.
    const categories = [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([name, ps]) => ({ name, podcasts: ps.slice(0, 16).map(toPodcast) }));

    return {
      subscriptions: subs.map((s) => toPodcast(s.podcast)),
      continueListening: await this.withPodcasts(
        userId,
        inProgress.map((p) => p.episode),
      ),
      latestFromSubscriptions: await this.withPodcasts(userId, latest),
      categories,
    };
  }

  async detail(id: string, userId: string): Promise<PodcastDetail> {
    let p = await this.prisma.podcast.findUnique({
      where: { id },
      select: {
        ...podcastSelect,
        description: true,
        rssUrl: true,
        lastFetchedAt: true,
        _count: { select: { subscribers: true, episodes: true } },
      },
    });
    if (!p) throw new NotFoundException('Podcast not found');
    const stale = !p.lastFetchedAt || Date.now() - p.lastFetchedAt.getTime() > REFRESH_AFTER_MS;
    if (stale) {
      const job = this.refresh(p.id, p.rssUrl);
      // First view of a show without episodes waits; otherwise refresh in the background.
      if (p._count.episodes === 0) {
        await job;
        p = (await this.prisma.podcast.findUnique({
          where: { id },
          select: {
            ...podcastSelect,
            description: true,
            rssUrl: true,
            lastFetchedAt: true,
            _count: { select: { subscribers: true, episodes: true } },
          },
        }))!;
      }
    }
    const [episodes, sub] = await Promise.all([
      this.prisma.episode.findMany({
        where: { podcastId: id },
        orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
        take: 100,
        select: episodeSelect,
      }),
      this.prisma.podcastSubscription.findUnique({
        where: { userId_podcastId: { userId, podcastId: id } },
      }),
    ]);
    const progress = await this.progressFor(
      userId,
      episodes.map((e) => e.id),
    );
    return {
      ...toPodcast(p),
      description: p.description,
      subscribed: !!sub,
      subscriberCount: p._count.subscribers,
      episodes: episodes.map((e) => ({
        ...this.toEpisode(e, progress),
        imageUrl: e.imageUrl ?? p.imageUrl,
      })),
    };
  }

  async episode(id: string, userId: string): Promise<EpisodeDetail> {
    const e = await this.prisma.episode.findUnique({
      where: { id },
      select: { ...episodeSelect, podcast: { select: podcastSelect } },
    });
    if (!e) throw new NotFoundException('Episode not found');
    const [withPodcast] = await this.withPodcasts(userId, [e]);
    return { ...withPodcast!, notesHtml: e.description };
  }

  async stream(id: string): Promise<StreamResponse> {
    const e = await this.prisma.episode.findUnique({
      where: { id },
      select: { audioUrl: true },
    });
    if (!e) throw new NotFoundException('Episode not found');
    const isHls = /\.m3u8(\?|$)/i.test(e.audioUrl);
    return {
      trackId: `ep:${id}`,
      url: e.audioUrl,
      kind: 'FULL',
      protocol: isHls ? 'hls' : 'progressive',
      mimeType: isHls ? 'application/vnd.apple.mpegurl' : null,
      // Public enclosure URLs don't expire; re-resolve daily anyway.
      expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      // The engine reports the real length once metadata loads.
      durationMs: null,
    };
  }

  // ── Writes ───────────────────────────────────────────────────────────────────

  async subscribe(userId: string, podcastId: string, on: boolean): Promise<void> {
    if (!on) {
      await this.prisma.podcastSubscription.deleteMany({ where: { userId, podcastId } });
      return;
    }
    const exists = await this.prisma.podcast.count({ where: { id: podcastId } });
    if (!exists) throw new NotFoundException('Podcast not found');
    await this.prisma.podcastSubscription.upsert({
      where: { userId_podcastId: { userId, podcastId } },
      create: { userId, podcastId },
      update: {},
    });
  }

  async saveProgress(
    userId: string,
    episodeId: string,
    input: EpisodeProgressInput,
  ): Promise<void> {
    const e = await this.prisma.episode.findUnique({
      where: { id: episodeId },
      select: { durationMs: true },
    });
    if (!e) throw new NotFoundException('Episode not found');
    // "Finished" within the last 30 s — or the last 5 % for short episodes.
    const slack = e.durationMs != null ? Math.min(COMPLETE_SLACK_MS, e.durationMs * 0.05) : 0;
    const completed =
      input.completed ?? (e.durationMs != null && input.positionMs >= e.durationMs - slack);
    const positionMs = completed ? 0 : input.positionMs;
    await this.prisma.episodeProgress.upsert({
      where: { userId_episodeId: { userId, episodeId } },
      create: { userId, episodeId, positionMs, completed },
      update: { positionMs, completed },
    });
  }
}
