import type { GenreSlug } from '@sonara/shared';
import type { NormalizedTrack } from '../../src/modules/catalog/catalog.types.js';
import { GENRE_SOURCES } from '../../src/modules/catalog/genre-map.js';
import { mergeTracks } from '../../src/modules/catalog/merge.js';
import {
  AudiusClient,
  isPlayableAudiusTrack,
  normalizeAudiusTrack,
} from '../../src/modules/catalog/providers/audius.client.js';
import {
  DeezerClient,
  normalizeDeezerTrack,
  type DeezerTrack,
} from '../../src/modules/catalog/providers/deezer.client.js';
import {
  JamendoClient,
  normalizeJamendoTrack,
} from '../../src/modules/catalog/providers/jamendo.client.js';
import { mapLimit } from '../../src/lib/concurrency.js';

export interface CollectOptions {
  deezerPerGenre: number;
  audiusPerGenre: number;
  jamendoPerGenre: number;
  /** Fetch full Deezer track records (adds ISRC/BPM/featured artists; one request per track). */
  enrichDeezer: boolean;
  audiusAppName: string;
  jamendoClientId?: string;
  log: (msg: string) => void;
}

export interface CollectResult {
  tracks: NormalizedTrack[];
  rawCount: number;
  bySource: Record<string, number>;
  failures: string[];
  globalChartDeezerIds: string[];
}

export async function collectCatalog(opts: CollectOptions): Promise<CollectResult> {
  const deezer = new DeezerClient();
  const audius = new AudiusClient(opts.audiusAppName);
  const jamendo = opts.jamendoClientId ? new JamendoClient(opts.jamendoClientId) : null;
  const failures: string[] = [];
  const raw: NormalizedTrack[] = [];
  const bySource: Record<string, number> = { deezer: 0, audius: 0, jamendo: 0 };

  // ── Deezer: genre charts / searches → (optionally) full track records ──
  const deezerByGenre = new Map<number, { track: DeezerTrack; genres: Set<GenreSlug> }>();
  const slugs = Object.keys(GENRE_SOURCES) as GenreSlug[];
  await mapLimit(slugs, 4, async (slug) => {
    const src = GENRE_SOURCES[slug];
    try {
      const list =
        src.deezerChart != null
          ? await deezer.chartTracks(src.deezerChart, opts.deezerPerGenre)
          : src.deezerSearch
            ? await deezer.searchTracks(src.deezerSearch, opts.deezerPerGenre)
            : [];
      for (const t of list.slice(0, opts.deezerPerGenre)) {
        const entry = deezerByGenre.get(t.id) ?? { track: t, genres: new Set<GenreSlug>() };
        entry.genres.add(slug);
        deezerByGenre.set(t.id, entry);
      }
    } catch (e) {
      failures.push(`deezer:${slug}: ${(e as Error).message}`);
    }
  });

  // Global top chart (used for the "Top 50" chart playlist).
  let globalChartDeezerIds: string[] = [];
  try {
    const top = await deezer.chartTracks(0, 50);
    globalChartDeezerIds = top.map((t) => String(t.id));
    for (const t of top) {
      if (!deezerByGenre.has(t.id)) deezerByGenre.set(t.id, { track: t, genres: new Set() });
    }
  } catch (e) {
    failures.push(`deezer:chart:0: ${(e as Error).message}`);
  }

  const entries = [...deezerByGenre.values()];
  opts.log(
    `Deezer: ${entries.length} unique tracks${opts.enrichDeezer ? ' — fetching ISRCs…' : ''}`,
  );
  let done = 0;
  const deezerTracks = await mapLimit(entries, 8, async ({ track, genres }) => {
    let full = track;
    if (opts.enrichDeezer) {
      try {
        full = { ...track, ...(await deezer.track(track.id)) };
      } catch (e) {
        failures.push(`deezer:track:${track.id}: ${(e as Error).message}`);
      }
      if (++done % 100 === 0) opts.log(`  …${done}/${entries.length}`);
    }
    return normalizeDeezerTrack(full, [...genres]);
  });
  raw.push(...deezerTracks);
  bySource.deezer = deezerTracks.length;

  // ── Audius: trending per genre (full streams) ──
  const audiusJobs = slugs.flatMap((slug) =>
    (GENRE_SOURCES[slug].audius ?? []).map((g) => ({ slug, g })),
  );
  await mapLimit(audiusJobs, 4, async ({ slug, g }) => {
    try {
      const per = Math.ceil(opts.audiusPerGenre / (GENRE_SOURCES[slug].audius?.length ?? 1));
      const list = (await audius.trending(g, per * 2)).filter(isPlayableAudiusTrack).slice(0, per);
      raw.push(...list.map((t) => normalizeAudiusTrack(t, [slug])));
      bySource.audius = (bySource.audius ?? 0) + list.length;
    } catch (e) {
      failures.push(`audius:${g}: ${(e as Error).message}`);
    }
  });

  // ── Jamendo (only with a client id) ──
  if (jamendo) {
    const jamendoJobs = slugs.flatMap((slug) =>
      (GENRE_SOURCES[slug].jamendo ?? []).map((tag) => ({ slug, tag })),
    );
    await mapLimit(jamendoJobs, 4, async ({ slug, tag }) => {
      try {
        const list = await jamendo.tracksByTag(tag, opts.jamendoPerGenre);
        raw.push(...list.map((t) => normalizeJamendoTrack(t, [slug])));
        bySource.jamendo = (bySource.jamendo ?? 0) + list.length;
      } catch (e) {
        failures.push(`jamendo:${tag}: ${(e as Error).message}`);
      }
    });
  } else {
    opts.log('Jamendo: skipped (JAMENDO_CLIENT_ID not set)');
  }

  const tracks = mergeTracks(raw).filter(
    (t) => t.durationMs > 0 && t.title.trim() && t.artists.length,
  );
  return { tracks, rawCount: raw.length, bySource, failures, globalChartDeezerIds };
}
