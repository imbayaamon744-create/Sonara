import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import {
  searchQuerySchema,
  suggestQuerySchema,
  type SearchQuery,
  type SearchResults,
  type SearchSuggestion,
} from '@sonara/shared';
import { RouteConfig } from '@nestjs/platform-fastify';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { SEARCH_SERVICE, type SearchService } from './search.types.js';

@Controller('search')
export class SearchController {
  constructor(@Inject(SEARCH_SERVICE) private readonly search: SearchService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=30')
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  find(
    @Query(new ZodPipe(searchQuerySchema)) q: SearchQuery,
    @CurrentUser() user: AuthPrincipal,
  ): Promise<SearchResults> {
    return this.search.search(q.q, {
      type: q.type,
      limit: q.limit,
      offset: q.offset,
      viewerId: user.userId,
    });
  }

  /** Type-ahead: called on (debounced) keystrokes. */
  @Get('suggest')
  @Header('Cache-Control', 'private, max-age=60')
  @RouteConfig({ rateLimit: { max: 300, timeWindow: '1 minute' } })
  suggest(
    @Query(new ZodPipe(suggestQuerySchema)) q: { q: string },
    @CurrentUser() user: AuthPrincipal,
  ): Promise<SearchSuggestion[]> {
    return this.search.suggest(q.q, user.userId);
  }
}
