import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  episodeProgressSchema,
  type EpisodeDetail,
  type EpisodeProgressInput,
  type PodcastBrowseResponse,
  type PodcastDetail,
  type PodcastDirectoryResult,
  type StreamResponse,
} from '@sonara/shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { PodcastsService } from './podcasts.service.js';

@Controller()
export class PodcastsController {
  constructor(private readonly podcasts: PodcastsService) {}

  @Get('podcasts')
  @Header('Cache-Control', 'no-store')
  browse(@CurrentUser() user: AuthPrincipal): Promise<PodcastBrowseResponse> {
    return this.podcasts.browse(user.userId);
  }

  /** Shows from the public directory (Apple). Open one to add it to Sonara. */
  @Get('podcasts/discover')
  @Header('Cache-Control', 'private, max-age=600')
  discover(
    @Query('q', new ZodPipe(z.string().trim().min(2).max(100))) q: string,
  ): Promise<PodcastDirectoryResult[]> {
    return this.podcasts.discover(q);
  }

  @Post('podcasts/import')
  importShow(
    @Body(new ZodPipe(z.object({ itunesId: z.number().int().positive() })))
    body: {
      itunesId: number;
    },
  ): Promise<{ id: string }> {
    return this.podcasts.importFromDirectory(body.itunesId);
  }

  @Get('podcasts/:id')
  @Header('Cache-Control', 'no-store')
  detail(@CurrentUser() user: AuthPrincipal, @Param('id') id: string): Promise<PodcastDetail> {
    return this.podcasts.detail(id, user.userId);
  }

  @Put('me/podcasts/:id')
  @HttpCode(204)
  subscribe(@CurrentUser() user: AuthPrincipal, @Param('id') id: string): Promise<void> {
    return this.podcasts.subscribe(user.userId, id, true);
  }

  @Delete('me/podcasts/:id')
  @HttpCode(204)
  unsubscribe(@CurrentUser() user: AuthPrincipal, @Param('id') id: string): Promise<void> {
    return this.podcasts.subscribe(user.userId, id, false);
  }

  @Get('episodes/:id')
  @Header('Cache-Control', 'no-store')
  episode(@CurrentUser() user: AuthPrincipal, @Param('id') id: string): Promise<EpisodeDetail> {
    return this.podcasts.episode(id, user.userId);
  }

  @Get('episodes/:id/stream')
  @Header('Cache-Control', 'no-store')
  stream(@Param('id') id: string): Promise<StreamResponse> {
    return this.podcasts.stream(id);
  }

  @Put('me/episodes/:id/progress')
  @HttpCode(204)
  progress(
    @CurrentUser() user: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(episodeProgressSchema)) body: EpisodeProgressInput,
  ): Promise<void> {
    return this.podcasts.saveProgress(user.userId, id, body);
  }
}
