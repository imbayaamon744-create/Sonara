import type { PrismaClient } from '../../generated/prisma/client.js';
import { DEFAULT_USER_AGENT } from '../../lib/http.js';
import { fetchPublicText } from '../../lib/safe-url.js';
import type { DirectoryPodcast } from './apple-directory.js';
import { parseFeed } from './rss.js';

/** Reads an RSS feed and upserts the show and its new episodes. Returns the podcast id. */
export async function importPodcastFeed(
  db: PrismaClient,
  rssUrl: string,
  hint?: Partial<DirectoryPodcast>,
  fetchImpl?: typeof fetch,
): Promise<string> {
  const xml = await fetchPublicText(rssUrl, { userAgent: DEFAULT_USER_AGENT, fetchImpl });
  const feed = parseFeed(xml);
  const data = {
    title: feed.title,
    publisher: feed.publisher,
    description: feed.description,
    imageUrl: feed.imageUrl ?? hint?.imageUrl ?? null,
    language: feed.language,
    explicit: feed.explicit,
    categories: feed.categories.length ? feed.categories : (hint?.genres ?? []).slice(0, 5),
    lastFetchedAt: new Date(),
  };
  const podcast = await db.podcast.upsert({
    where: { rssUrl },
    create: { rssUrl, ...data },
    update: data,
    select: { id: true },
  });
  if (feed.episodes.length) {
    await db.episode.createMany({
      data: feed.episodes.map((e) => ({ podcastId: podcast.id, ...e })),
      skipDuplicates: true,
    });
  }
  return podcast.id;
}
