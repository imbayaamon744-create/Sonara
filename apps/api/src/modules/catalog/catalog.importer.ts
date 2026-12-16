import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { NormalizedTrack } from './catalog.types.js';
import { persistCatalog, upsertSystemPlaylist } from './catalog.persist.js';
import { mergeTracks } from './merge.js';

/**
 * Persists provider results as normalized Sonara entities (artists, albums, tracks) so that
 * everything the UI shows has a stable Sonara id. Merges duplicates by ISRC first.
 */
@Injectable()
export class CatalogImporter {
  private readonly logger = new Logger(CatalogImporter.name);
  private genreIds: Promise<Map<string, string>> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private genres(): Promise<Map<string, string>> {
    this.genreIds ??= this.prisma.genre
      .findMany({ select: { id: true, slug: true } })
      .then((rows) => new Map(rows.map((g) => [g.slug, g.id])))
      .catch((e: unknown) => {
        this.genreIds = null;
        throw e;
      });
    return this.genreIds;
  }

  /** Returns Sonara track ids in the order of the (de-duplicated) input. */
  async importTracks(tracks: NormalizedTrack[]): Promise<string[]> {
    const usable = mergeTracks(tracks.filter((t) => t.artists.length > 0 && t.title.trim()));
    if (!usable.length) return [];
    // Small batches: concurrency 1 keeps us friendly to poolers (Supabase) and PGlite in tests.
    const { trackIds } = await persistCatalog(
      this.prisma,
      usable,
      await this.genres(),
      () => undefined,
      2,
    );
    return trackIds;
  }

  async replaceChart(
    systemKey: string,
    title: string,
    description: string,
    tracks: NormalizedTrack[],
  ): Promise<void> {
    const ids = await this.importTracks(tracks);
    if (!ids.length) return;
    const art = await this.prisma.track.findFirst({
      where: { id: { in: ids }, album: { imageUrl: { not: null } } },
      select: { album: { select: { imageUrl: true } } },
    });
    await upsertSystemPlaylist(this.prisma, {
      systemKey,
      kind: 'CHART',
      title,
      description,
      trackIds: [...new Set(ids)],
      imageUrl: art?.album?.imageUrl ?? null,
    });
    this.logger.log(`Chart ${systemKey} refreshed (${ids.length} tracks)`);
  }
}
