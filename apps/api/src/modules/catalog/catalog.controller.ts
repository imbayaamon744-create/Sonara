import {
  BadRequestException,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Query,
} from '@nestjs/common';
import {
  idParamSchema,
  radioQuerySchema,
  type AlbumDetail,
  type AlbumSummary,
  type ArtistDetail,
  type GenreDetail,
  type GenreSummary,
  type PlaylistDetail,
  type RadioQuery,
  type RadioResponse,
  type StreamResponse,
  type TrackSummary,
} from '@sonara/shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { CatalogService } from './catalog.service.js';
import { AUDIO_QUALITY_ORDER } from './music-provider.js';
import { RadioService } from './radio.service.js';
import { effectiveQuality, StreamService } from './stream.service.js';

const id = new ZodPipe(idParamSchema.shape.id);
const slug = new ZodPipe(z.string().regex(/^[a-z0-9-]{1,40}$/));
const qualityPipe = new ZodPipe(z.enum(AUDIO_QUALITY_ORDER).optional());
const idsPipe = new ZodPipe(
  z
    .string()
    .max(64 * 51)
    .transform((s) => s.split(',').filter(Boolean))
    .pipe(z.array(idParamSchema.shape.id).min(1).max(50)),
);

/** Authenticated users only (global guard); private caching is safe for catalog reads. */
const CATALOG_CACHE = 'private, max-age=60, stale-while-revalidate=300';

@Controller()
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly streams: StreamService,
    private readonly radioService: RadioService,
  ) {}

  @Get('genres')
  @Header('Cache-Control', 'private, max-age=3600')
  genres(): Promise<GenreSummary[]> {
    return this.catalog.genres();
  }

  @Get('genres/:slug')
  @Header('Cache-Control', CATALOG_CACHE)
  genre(@Param('slug', slug) s: string): Promise<GenreDetail> {
    return this.catalog.genre(s);
  }

  @Get('tracks')
  @Header('Cache-Control', CATALOG_CACHE)
  tracks(@Query('ids', idsPipe) ids: string[]): Promise<TrackSummary[]> {
    return this.catalog.tracks(ids);
  }

  @Get('tracks/:id')
  @Header('Cache-Control', CATALOG_CACHE)
  track(@Param('id', id) trackId: string): Promise<TrackSummary> {
    return this.catalog.track(trackId);
  }

  /** Short-lived playable URL — never cached by the browser. */
  @Get('tracks/:id/stream')
  @Header('Cache-Control', 'no-store')
  stream(
    @Param('id', id) trackId: string,
    @Query('quality', qualityPipe) quality: (typeof AUDIO_QUALITY_ORDER)[number] | undefined,
    @CurrentUser() user: AuthPrincipal,
  ): Promise<StreamResponse> {
    return this.streams.resolve(trackId, effectiveQuality(quality, user.plan));
  }

  /**
   * Offline download (Premium): a URL for the whole file. Only full-length progressive streams
   * qualify — previews and HLS can't be saved as a single file.
   */
  @Get('tracks/:id/download')
  @Header('Cache-Control', 'no-store')
  async download(
    @Param('id', id) trackId: string,
    @CurrentUser() user: AuthPrincipal,
  ): Promise<StreamResponse> {
    if (user.plan !== 'PREMIUM')
      throw new ForbiddenException({
        message: 'Downloads are part of Premium.',
        code: 'PREMIUM_REQUIRED',
      });
    const s = await this.streams.resolve(trackId, effectiveQuality(undefined, user.plan));
    if (s.kind !== 'FULL' || s.protocol !== 'progressive')
      throw new ConflictException({
        message: 'This track can’t be downloaded.',
        code: 'NOT_DOWNLOADABLE',
      });
    return s;
  }

  @Get('albums/:id')
  @Header('Cache-Control', CATALOG_CACHE)
  album(@Param('id', id) albumId: string): Promise<AlbumDetail> {
    return this.catalog.album(albumId);
  }

  @Get('artists/:id')
  @Header('Cache-Control', CATALOG_CACHE)
  artist(@Param('id', id) artistId: string): Promise<ArtistDetail> {
    return this.catalog.artist(artistId);
  }

  @Get('playlists/:id')
  @Header('Cache-Control', 'private, no-cache')
  playlist(
    @Param('id', id) playlistId: string,
    @CurrentUser() user: AuthPrincipal,
  ): Promise<PlaylistDetail> {
    return this.catalog.playlist(playlistId, user.userId);
  }

  @Get('browse/charts')
  @Header('Cache-Control', CATALOG_CACHE)
  charts() {
    return this.catalog.charts();
  }

  @Get('browse/new-releases')
  @Header('Cache-Control', CATALOG_CACHE)
  newReleases(): Promise<AlbumSummary[]> {
    return this.catalog.newReleases();
  }

  @Get('radio')
  @Header('Cache-Control', 'private, max-age=300')
  radio(@Query(new ZodPipe(radioQuerySchema)) q: RadioQuery): Promise<RadioResponse> {
    if (!q.seed) throw new BadRequestException('seed is required');
    return this.radioService.radio(q.seed, q.limit);
  }
}
