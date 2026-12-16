import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PgTrgmSearchService } from './pg-trgm-search.service.js';
import { SearchController } from './search.controller.js';
import { SEARCH_SERVICE } from './search.types.js';

@Module({
  imports: [CatalogModule],
  controllers: [SearchController],
  // Swap the implementation here (e.g. a MeilisearchService) without touching callers.
  providers: [{ provide: SEARCH_SERVICE, useClass: PgTrgmSearchService }],
  exports: [SEARCH_SERVICE],
})
export class SearchModule {}
