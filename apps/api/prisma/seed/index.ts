/**
 * Idempotent catalog seed: plans, genres, ≥500 tracks across 20+ genres from keyless
 * providers (Deezer previews, Audius full streams; Jamendo when JAMENDO_CLIENT_ID is set),
 * de-duplicated by ISRC, plus editorial genre playlists and a global chart.
 *
 *   pnpm --filter @sonara/api db:seed
 *
 * Tunables (env): SEED_DEEZER_PER_GENRE=30 SEED_AUDIUS_PER_GENRE=12 SEED_JAMENDO_PER_GENRE=10
 *                 SEED_ENRICH=true SEED_MIN_TRACKS=500
 *                 SEED_DRY_RUN=true  → fetch + merge + report only; no database needed
 *                 SEED_CONCURRENCY=6 → parallel DB writes (use 1 for single-connection servers)
 *                 SEED_PODCASTS=40   → top podcasts to import from Apple's directory (0 = skip)
 *                 SEED_ONLY=podcasts → refresh podcasts only (pnpm db:seed:podcasts)
 */
import { existsSync } from 'node:fs';
import { createPrismaClient, loadCa } from '../../src/infra/prisma/create-client.js';
import { collectCatalog } from './collect.js';
import { seedPodcasts } from './podcasts.js';
import {
  persistCatalog,
  seedGenres,
  seedPlans,
  seedSystemPlaylists,
} from '../../src/modules/catalog/catalog.persist.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const int = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
};
const log = (m: string) => console.log(m);

async function collect() {
  log('▸ Fetching catalog from providers');
  const collected = await collectCatalog({
    deezerPerGenre: int('SEED_DEEZER_PER_GENRE', 30),
    audiusPerGenre: int('SEED_AUDIUS_PER_GENRE', 12),
    jamendoPerGenre: int('SEED_JAMENDO_PER_GENRE', 10),
    enrichDeezer: process.env.SEED_ENRICH !== 'false',
    audiusAppName: process.env.AUDIUS_APP_NAME || 'sonara-dev',
    jamendoClientId: process.env.JAMENDO_CLIENT_ID || undefined,
    log,
  });
  log(
    `  raw ${collected.rawCount} (${Object.entries(collected.bySource)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}) → ${collected.tracks.length} unique after ISRC merge`,
  );
  if (collected.failures.length) {
    log(`  ${collected.failures.length} non-fatal fetch failures (first 5):`);
    for (const f of collected.failures.slice(0, 5)) log(`    - ${f}`);
  }
  const genres = new Set(collected.tracks.flatMap((t) => t.genres));
  const full = collected.tracks.filter((t) => t.stream.kind === 'FULL').length;
  const withIsrc = collected.tracks.filter((t) => t.isrc).length;
  log(`  ${genres.size} genres covered · ${full} full-stream · ${withIsrc} with ISRC`);

  const min = int('SEED_MIN_TRACKS', 500);
  if (collected.tracks.length < min || genres.size < 20) {
    throw new Error(
      `Collected ${collected.tracks.length} tracks across ${genres.size} genres (need ≥ ${min} and ≥ 20). Providers may be rate-limiting — retry shortly.`,
    );
  }
  return collected;
}

async function main(): Promise<void> {
  const started = Date.now();
  if (process.env.SEED_DRY_RUN === 'true') {
    await collect();
    log(`✔ Dry run complete in ${Math.round((Date.now() - started) / 1000)}s — nothing written.`);
    return;
  }

  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url)
    throw new Error('Set DATABASE_URL (and DIRECT_URL for Supabase) in apps/api/.env first.');

  const concurrency = int('SEED_CONCURRENCY', 6);
  const db = createPrismaClient(url, loadCa(process.env.DATABASE_SSL_CA), concurrency + 2);
  try {
    if (process.env.SEED_ONLY === 'podcasts') {
      log('▸ Podcasts (Apple top shows + RSS)');
      const p = await seedPodcasts(db, int('SEED_PODCASTS', 40), log);
      const [shows, episodes] = await Promise.all([db.podcast.count(), db.episode.count()]);
      log(
        `✔ Podcasts done in ${Math.round((Date.now() - started) / 1000)}s — ${p.imported} imported, ` +
          `${p.failed} unavailable; ${shows} shows / ${episodes} episodes in the database.`,
      );
      return;
    }
    log('▸ Plans & genres');
    await seedPlans(db);
    const genreIds = await seedGenres(db);

    const collected = await collect();

    log('▸ Writing catalog');
    const { summary } = await persistCatalog(db, collected.tracks, genreIds, log, concurrency);

    log('▸ Editorial & chart playlists');
    const playlists = await seedSystemPlaylists(db, genreIds, collected.globalChartDeezerIds);

    const podcastLimit = Number(process.env.SEED_PODCASTS ?? 40);
    if (podcastLimit > 0) {
      log('▸ Podcasts (Apple top shows + RSS)');
      const p = await seedPodcasts(db, podcastLimit, log);
      log(`  ${p.imported} shows imported, ${p.failed} feeds unavailable`);
    }

    const [tracks, genresWithTracks, full, preview] = await Promise.all([
      db.track.count(),
      db.genre.count({ where: { tracks: { some: {} } } }),
      db.track.count({ where: { streamKind: 'FULL' } }),
      db.track.count({ where: { streamKind: 'PREVIEW' } }),
    ]);
    log(
      `✔ Seed complete in ${Math.round((Date.now() - started) / 1000)}s — ` +
        `${tracks} tracks (${full} full, ${preview} preview) across ${genresWithTracks} genres; ` +
        `${summary.artists} artists, ${summary.albums} albums, ${playlists} playlists ` +
        `(this run: ${summary.tracksCreated} created, ${summary.tracksUpdated} updated).`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(`✖ Seed failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
