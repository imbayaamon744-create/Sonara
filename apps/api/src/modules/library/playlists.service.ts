import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AddPlaylistTracksInput,
  CreateFolderInput,
  CreatePlaylistInput,
  LibraryFolder,
  PlaylistSummary,
  ReorderPlaylistInput,
  UpdateFolderInput,
  UpdatePlaylistInput,
} from '@sonara/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { playlistSelect, toPlaylist } from '../catalog/catalog.mappers.js';

/** Gap between consecutive positions; inserts take the midpoint until gaps get tiny. */
const STEP = 1024;
const MIN_GAP = 1e-6;
export const MAX_PLAYLIST_TRACKS = 10_000;

@Injectable()
export class PlaylistsService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Access ─────────────────────────────────────────────────────────────────────

  /** Owner only (rename, delete, privacy). */
  private async owned(id: string, userId: string) {
    const p = await this.prisma.playlist.findUnique({
      where: { id },
      select: { id: true, ownerId: true, kind: true, isPublic: true, isCollaborative: true },
    });
    if (!p || (p.ownerId !== userId && !p.isPublic))
      throw new NotFoundException('Playlist not found');
    if (p.ownerId !== userId || p.kind !== 'USER') {
      throw new ForbiddenException('Only the owner can change this playlist');
    }
    return p;
  }

  /** Owner, or anyone when the playlist is public + collaborative (add/remove/reorder tracks). */
  private async editable(id: string, userId: string) {
    const p = await this.prisma.playlist.findUnique({
      where: { id },
      select: { id: true, ownerId: true, kind: true, isPublic: true, isCollaborative: true },
    });
    if (!p || (p.ownerId !== userId && !p.isPublic))
      throw new NotFoundException('Playlist not found');
    const allowed =
      p.kind === 'USER' && (p.ownerId === userId || (p.isCollaborative && p.isPublic));
    if (!allowed) throw new ForbiddenException('You can’t edit this playlist');
    return p;
  }

  // ── Playlists ──────────────────────────────────────────────────────────────────

  async create(userId: string, input: CreatePlaylistInput): Promise<PlaylistSummary> {
    if (input.folderId) await this.ownFolder(input.folderId, userId);
    const count = await this.prisma.playlist.count({ where: { ownerId: userId, kind: 'USER' } });
    const title = input.title === 'My playlist' ? `My playlist #${count + 1}` : input.title;
    const p = await this.prisma.playlist.create({
      data: {
        ownerId: userId,
        kind: 'USER',
        title,
        description: input.description || null,
        isPublic: input.isPublic,
        folderId: input.folderId ?? null,
      },
      select: { id: true },
    });
    if (input.trackIds?.length) {
      await this.addTracks(p.id, userId, {
        trackIds: input.trackIds.slice(0, 500),
        skipDuplicates: false,
      });
    }
    return this.summary(p.id);
  }

  async update(id: string, userId: string, input: UpdatePlaylistInput): Promise<PlaylistSummary> {
    await this.owned(id, userId);
    if (input.folderId) await this.ownFolder(input.folderId, userId);
    await this.prisma.playlist.update({
      where: { id },
      data: {
        ...input,
        description: input.description === '' ? null : input.description,
        // Collaborative playlists must be public so collaborators can open them.
        ...(input.isCollaborative ? { isPublic: true } : {}),
        ...(input.isPublic === false ? { isCollaborative: false } : {}),
      },
    });
    return this.summary(id);
  }

  async remove(id: string, userId: string): Promise<void> {
    await this.owned(id, userId);
    await this.prisma.playlist.delete({ where: { id } });
  }

  private async summary(id: string): Promise<PlaylistSummary> {
    return toPlaylist(
      await this.prisma.playlist.findUniqueOrThrow({ where: { id }, select: playlistSelect }),
    );
  }

  // ── Tracks ─────────────────────────────────────────────────────────────────────

  async addTracks(
    id: string,
    userId: string,
    input: AddPlaylistTracksInput,
  ): Promise<{ added: number }> {
    await this.editable(id, userId);
    const known = new Set(
      (
        await this.prisma.track.findMany({
          where: { id: { in: [...new Set(input.trackIds)] } },
          select: { id: true },
        })
      ).map((t) => t.id),
    );
    let ids = input.trackIds.filter((t) => known.has(t));
    const items = await this.prisma.playlistTrack.findMany({
      where: { playlistId: id },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { id: true, position: true, trackId: true },
    });
    if (input.skipDuplicates) {
      const present = new Set(items.map((i) => i.trackId));
      ids = ids.filter((t, i) => !present.has(t) && ids.indexOf(t) === i);
    }
    if (ids.length === 0) return { added: 0 };
    if (items.length + ids.length > MAX_PLAYLIST_TRACKS) {
      throw new ForbiddenException(`Playlists can hold up to ${MAX_PLAYLIST_TRACKS} tracks`);
    }

    const at = Math.min(input.position ?? items.length, items.length);
    let before = at > 0 ? items[at - 1]!.position : 0;
    const after = at < items.length ? items[at]!.position : before + STEP * (ids.length + 1);
    if ((after - before) / (ids.length + 1) < MIN_GAP) {
      await this.renumber(id);
      return this.addTracks(id, userId, input);
    }
    const gap = (after - before) / (ids.length + 1);
    await this.prisma.playlistTrack.createMany({
      data: ids.map((trackId) => {
        before += gap;
        return { playlistId: id, trackId, position: before, addedById: userId };
      }),
    });
    await this.touch(id);
    return { added: ids.length };
  }

  async removeItems(id: string, userId: string, itemIds: string[]): Promise<{ removed: number }> {
    await this.editable(id, userId);
    const { count } = await this.prisma.playlistTrack.deleteMany({
      where: { playlistId: id, id: { in: itemIds } },
    });
    if (count) await this.touch(id);
    return { removed: count };
  }

  /** Moves one item to `toIndex` in the current order (drag-and-drop or Move up / Move down). */
  async reorder(
    id: string,
    userId: string,
    { itemId, toIndex }: ReorderPlaylistInput,
  ): Promise<void> {
    await this.editable(id, userId);
    const items = await this.prisma.playlistTrack.findMany({
      where: { playlistId: id },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { id: true, position: true },
    });
    const from = items.findIndex((i) => i.id === itemId);
    if (from === -1) throw new NotFoundException('That track isn’t in this playlist');
    const rest = items.filter((i) => i.id !== itemId);
    const to = Math.min(toIndex, rest.length);
    if (to === from) return;
    const lower = to > 0 ? rest[to - 1]!.position : (rest[0]?.position ?? STEP) - STEP;
    const upper = to < rest.length ? rest[to]!.position : lower + 2 * STEP;
    if (upper - lower < MIN_GAP) {
      await this.renumber(id);
      return this.reorder(id, userId, { itemId, toIndex });
    }
    await this.prisma.playlistTrack.update({
      where: { id: itemId },
      data: { position: (lower + upper) / 2 },
    });
    await this.touch(id);
  }

  private async renumber(id: string): Promise<void> {
    const items = await this.prisma.playlistTrack.findMany({
      where: { playlistId: id },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    await this.prisma.$transaction(
      items.map((it, i) =>
        this.prisma.playlistTrack.update({
          where: { id: it.id },
          data: { position: (i + 1) * STEP },
        }),
      ),
    );
  }

  /** Bumps updatedAt and refreshes the automatic cover (first track's artwork). */
  private async touch(id: string): Promise<void> {
    const first = await this.prisma.playlistTrack.findFirst({
      where: { playlistId: id, track: { album: { imageUrl: { not: null } } } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { track: { select: { album: { select: { imageUrl: true } } } } },
    });
    await this.prisma.playlist.update({
      where: { id },
      data: { imageUrl: first?.track.album?.imageUrl ?? null, updatedAt: new Date() },
    });
  }

  // ── Folders ────────────────────────────────────────────────────────────────────

  private async ownFolder(id: string, userId: string) {
    const f = await this.prisma.playlistFolder.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!f || f.ownerId !== userId) throw new NotFoundException('Folder not found');
  }

  async createFolder(userId: string, input: CreateFolderInput): Promise<LibraryFolder> {
    if (input.parentId) await this.ownFolder(input.parentId, userId);
    const count = await this.prisma.playlistFolder.count({ where: { ownerId: userId } });
    return this.prisma.playlistFolder.create({
      data: {
        ownerId: userId,
        name: input.name,
        parentId: input.parentId ?? null,
        position: count,
      },
      select: { id: true, name: true, parentId: true },
    });
  }

  async updateFolder(id: string, userId: string, input: UpdateFolderInput): Promise<LibraryFolder> {
    await this.ownFolder(id, userId);
    if (input.parentId) {
      await this.ownFolder(input.parentId, userId);
      // Refuse cycles (moving a folder into itself or one of its descendants).
      let cursor: string | null = input.parentId;
      while (cursor) {
        if (cursor === id) throw new ForbiddenException('A folder can’t be moved inside itself');
        const parent: { parentId: string | null } | null =
          await this.prisma.playlistFolder.findUnique({
            where: { id: cursor },
            select: { parentId: true },
          });
        cursor = parent?.parentId ?? null;
      }
    }
    return this.prisma.playlistFolder.update({
      where: { id },
      data: input,
      select: { id: true, name: true, parentId: true },
    });
  }

  /** Deleting a folder keeps its playlists (they move to the top level). */
  async removeFolder(id: string, userId: string): Promise<void> {
    await this.ownFolder(id, userId);
    await this.prisma.playlistFolder.delete({ where: { id } });
  }
}
