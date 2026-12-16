import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { HomeService } from './home.service.js';
import { LibraryController } from './library.controller.js';
import { LibraryService } from './library.service.js';
import { PlaylistsService } from './playlists.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [CatalogModule, AuthModule],
  controllers: [LibraryController, ProfileController],
  providers: [LibraryService, PlaylistsService, HomeService, ProfileService],
  exports: [LibraryService, PlaylistsService, ProfileService],
})
export class LibraryModule {}
