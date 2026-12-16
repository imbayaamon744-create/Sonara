import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CatalogImporter } from './catalog.importer.js';
import { CatalogService } from './catalog.service.js';
import { ProviderRegistry } from './provider-registry.js';
import { RadioService } from './radio.service.js';
import { StreamService } from './stream.service.js';

@Module({
  controllers: [CatalogController],
  providers: [ProviderRegistry, CatalogImporter, CatalogService, StreamService, RadioService],
  exports: [ProviderRegistry, CatalogImporter, CatalogService, RadioService],
})
export class CatalogModule {}
