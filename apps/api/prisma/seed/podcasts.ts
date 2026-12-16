import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { mapLimit } from '../../src/lib/concurrency.js';
import { topPodcasts, type DirectoryPodcast } from '../../src/modules/podcasts/apple-directory.js';
import { importPodcastFeed } from '../../src/modules/podcasts/podcast-import.js';

/**
 * Imports Apple's current top shows (public directory + public RSS feeds, no keys).
 * Idempotent: shows are keyed by feed URL, episodes by (show, guid).
 */
export async function seedPodcasts(
  db: PrismaClient,
  limit: number,
  log: (m: string) => void,
): Promise<{ imported: number; failed: number }> {
  const shows = await topPodcasts('us', Math.min(limit, 100)).catch((e: unknown) => {
    log(`  ! Podcast directory unavailable (${(e as Error).message}) — skipping podcasts.`);
    return [] as DirectoryPodcast[];
  });
  let imported = 0;
  let failed = 0;
  await mapLimit(shows.slice(0, limit), 4, async (show) => {
    try {
      await importPodcastFeed(db, show.feedUrl, show);
      imported++;
    } catch (e) {
      failed++;
      log(`  ! ${show.title}: ${(e as Error).message}`);
    }
  });
  return { imported, failed };
}
