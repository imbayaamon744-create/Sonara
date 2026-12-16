import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  addPlaylistTracksSchema,
  createFolderSchema,
  createPlaylistSchema,
  idParamSchema,
  idsQuerySchema,
  pageQuerySchema,
  removePlaylistItemsSchema,
  reorderPlaylistSchema,
  updateFolderSchema,
  updatePlaylistSchema,
  type AddPlaylistTracksInput,
  type ContainsResponse,
  type CreateFolderInput,
  type CreatePlaylistInput,
  type HomeResponse,
  type LibraryFolder,
  type LibraryResponse,
  type LikedTrack,
  type Page,
  type PageQuery,
  type PlaylistSummary,
  type RemovePlaylistItemsInput,
  type ReorderPlaylistInput,
  type UpdateFolderInput,
  type UpdatePlaylistInput,
} from '@sonara/shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { HomeService } from './home.service.js';
import { LibraryService, type SavedKind } from './library.service.js';
import { PlaylistsService } from './playlists.service.js';

const id = new ZodPipe(idParamSchema.shape.id);
const kind = new ZodPipe(z.enum(['track', 'album', 'artist', 'playlist']));

@Controller()
export class LibraryController {
  constructor(
    private readonly library: LibraryService,
    private readonly playlists: PlaylistsService,
    private readonly homeService: HomeService,
  ) {}

  @Get('me/home')
  @Header('Cache-Control', 'private, no-cache')
  home(@CurrentUser() user: AuthPrincipal): Promise<HomeResponse> {
    return this.homeService.home(user.userId);
  }

  @Get('me/library')
  @Header('Cache-Control', 'private, no-cache')
  summary(@CurrentUser() user: AuthPrincipal): Promise<LibraryResponse> {
    return this.library.summary(user.userId);
  }

  @Get('me/likes')
  @Header('Cache-Control', 'private, no-cache')
  likes(
    @CurrentUser() user: AuthPrincipal,
    @Query(new ZodPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<Page<LikedTrack>> {
    return this.library.likes(user.userId, page);
  }

  /** Which of `ids` are saved — e.g. `?type=track&ids=a,b,c`. */
  @Get('me/library/contains')
  @Header('Cache-Control', 'private, no-cache')
  contains(
    @CurrentUser() user: AuthPrincipal,
    @Query('type', kind) type: SavedKind,
    @Query('ids', new ZodPipe(idsQuerySchema)) ids: string[],
  ): Promise<ContainsResponse> {
    return this.library.contains(user.userId, type, ids);
  }

  /** Like a track, save an album/playlist, follow an artist. Idempotent. */
  @Put('me/library/:type/:id')
  @HttpCode(204)
  async save(
    @CurrentUser() user: AuthPrincipal,
    @Param('type', kind) type: SavedKind,
    @Param('id', id) itemId: string,
  ): Promise<void> {
    await this.library.save(user.userId, type, itemId);
  }

  @Delete('me/library/:type/:id')
  @HttpCode(204)
  async unsave(
    @CurrentUser() user: AuthPrincipal,
    @Param('type', kind) type: SavedKind,
    @Param('id', id) itemId: string,
  ): Promise<void> {
    await this.library.unsave(user.userId, type, itemId);
  }

  // ── Playlists ──────────────────────────────────────────────────────────────────

  @Post('playlists')
  createPlaylist(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(createPlaylistSchema)) body: CreatePlaylistInput,
  ): Promise<PlaylistSummary> {
    return this.playlists.create(user.userId, body);
  }

  @Patch('playlists/:id')
  updatePlaylist(
    @CurrentUser() user: AuthPrincipal,
    @Param('id', id) playlistId: string,
    @Body(new ZodPipe(updatePlaylistSchema)) body: UpdatePlaylistInput,
  ): Promise<PlaylistSummary> {
    return this.playlists.update(playlistId, user.userId, body);
  }

  @Delete('playlists/:id')
  @HttpCode(204)
  async deletePlaylist(@CurrentUser() user: AuthPrincipal, @Param('id', id) playlistId: string) {
    await this.playlists.remove(playlistId, user.userId);
  }

  @Post('playlists/:id/tracks')
  addTracks(
    @CurrentUser() user: AuthPrincipal,
    @Param('id', id) playlistId: string,
    @Body(new ZodPipe(addPlaylistTracksSchema)) body: AddPlaylistTracksInput,
  ): Promise<{ added: number }> {
    return this.playlists.addTracks(playlistId, user.userId, body);
  }

  /** Remove by item id (a track can be in a playlist more than once). */
  @Post('playlists/:id/tracks/remove')
  @HttpCode(200)
  removeTracks(
    @CurrentUser() user: AuthPrincipal,
    @Param('id', id) playlistId: string,
    @Body(new ZodPipe(removePlaylistItemsSchema)) body: RemovePlaylistItemsInput,
  ): Promise<{ removed: number }> {
    return this.playlists.removeItems(playlistId, user.userId, body.itemIds);
  }

  @Post('playlists/:id/tracks/reorder')
  @HttpCode(204)
  async reorder(
    @CurrentUser() user: AuthPrincipal,
    @Param('id', id) playlistId: string,
    @Body(new ZodPipe(reorderPlaylistSchema)) body: ReorderPlaylistInput,
  ): Promise<void> {
    await this.playlists.reorder(playlistId, user.userId, body);
  }

  // ── Folders ────────────────────────────────────────────────────────────────────

  @Post('me/folders')
  createFolder(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(createFolderSchema)) body: CreateFolderInput,
  ): Promise<LibraryFolder> {
    return this.playlists.createFolder(user.userId, body);
  }

  @Patch('me/folders/:id')
  updateFolder(
    @CurrentUser() user: AuthPrincipal,
    @Param('id', id) folderId: string,
    @Body(new ZodPipe(updateFolderSchema)) body: UpdateFolderInput,
  ): Promise<LibraryFolder> {
    return this.playlists.updateFolder(folderId, user.userId, body);
  }

  @Delete('me/folders/:id')
  @HttpCode(204)
  async deleteFolder(@CurrentUser() user: AuthPrincipal, @Param('id', id) folderId: string) {
    await this.playlists.removeFolder(folderId, user.userId);
  }
}
