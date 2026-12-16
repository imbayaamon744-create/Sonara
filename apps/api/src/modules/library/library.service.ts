import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  ContainsResponse,
  LibraryResponse,
  LikedTrack,
  Page,
  PageQuery,
} from '@sonara/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  albumSelect,
  artistSelect,
  playlistSelect,
  toAlbum,
  toArtist,
  toPlaylist,
  toTrack,
  trackSelect,
} from '../catalog/catalog.mappers.js';

export type SavedKind = 'track' | 'album' | 'artist' | 'playlist';

const contains = (ids: string[], found: string[]): ContainsResponse => {
  const set = new Set(found);
  return Object.fromEntries(ids.map((id) => [id, set.has(id)]));
};

/** Liked songs, saved albums and playlists, followed artists. */
@Injectable()
export class LibraryService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string): Promise<LibraryResponse> {
    const [likedCount, owned, saved, folders, albums, artists] = await Promise.all([
      this.prisma.like.count({ where: { userId } }),
      this.prisma.playlist.findMany({
        where: { ownerId: userId, kind: 'USER' },
        orderBy: { updatedAt: 'desc' },
        select: { ...playlistSelect, folderId: true, createdAt: true },
      }),
      this.prisma.savedPlaylist.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, playlist: { select: { ...playlistSelect, folderId: true } } },
      }),
      this.prisma.playlistFolder.findMany({
        where: { ownerId: userId },
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, parentId: true },
      }),
      this.prisma.savedAlbum.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, album: { select: albumSelect } },
      }),
      this.prisma.artistFollow.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, artist: { select: artistSelect } },
      }),
    ]);
    return {
      likedCount,
      playlists: [
        ...owned.map((p) => ({
          ...toPlaylist(p),
          folderId: p.folderId,
          owned: true,
          addedAt: p.createdAt.toISOString(),
        })),
        ...saved.map((s) => ({
          ...toPlaylist(s.playlist),
          // Folders organise your own playlists; saved ones stay at the top level.
          folderId: null,
          owned: false,
          addedAt: s.createdAt.toISOString(),
        })),
      ],
      folders,
      albums: albums.map((a) => ({ ...toAlbum(a.album), addedAt: a.createdAt.toISOString() })),
      artists: artists.map((a) => ({ ...toArtist(a.artist), addedAt: a.createdAt.toISOString() })),
    };
  }

  async likes(userId: string, { limit, offset }: PageQuery): Promise<Page<LikedTrack>> {
    const [total, rows] = await Promise.all([
      this.prisma.like.count({ where: { userId } }),
      this.prisma.like.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        select: { createdAt: true, track: { select: trackSelect } },
      }),
    ]);
    return {
      items: rows.map((r) => ({ addedAt: r.createdAt.toISOString(), track: toTrack(r.track) })),
      total,
      offset,
      limit,
    };
  }

  /** Idempotent save. Throws 404 for unknown ids so typos don't silently succeed. */
  async save(userId: string, kind: SavedKind, id: string): Promise<void> {
    switch (kind) {
      case 'track':
        await this.mustExist(this.prisma.track.count({ where: { id } }), 'Track');
        await this.prisma.like.upsert({
          where: { userId_trackId: { userId, trackId: id } },
          create: { userId, trackId: id },
          update: {},
        });
        return;
      case 'album':
        await this.mustExist(this.prisma.album.count({ where: { id } }), 'Album');
        await this.prisma.savedAlbum.upsert({
          where: { userId_albumId: { userId, albumId: id } },
          create: { userId, albumId: id },
          update: {},
        });
        return;
      case 'artist': {
        await this.mustExist(this.prisma.artist.count({ where: { id } }), 'Artist');
        const existing = await this.prisma.artistFollow.findUnique({
          where: { userId_artistId: { userId, artistId: id } },
        });
        if (existing) return;
        await this.prisma.$transaction([
          this.prisma.artistFollow.create({ data: { userId, artistId: id } }),
          this.prisma.artist.update({ where: { id }, data: { followerCount: { increment: 1 } } }),
        ]);
        return;
      }
      case 'playlist': {
        const p = await this.prisma.playlist.findUnique({
          where: { id },
          select: { ownerId: true, isPublic: true },
        });
        // You can't "save" your own playlist, or a private one you can't see.
        if (!p || p.ownerId === userId || (!p.isPublic && p.ownerId !== null)) {
          throw new NotFoundException('Playlist not found');
        }
        const existing = await this.prisma.savedPlaylist.findUnique({
          where: { userId_playlistId: { userId, playlistId: id } },
        });
        if (existing) return;
        await this.prisma.$transaction([
          this.prisma.savedPlaylist.create({ data: { userId, playlistId: id } }),
          this.prisma.playlist.update({ where: { id }, data: { followerCount: { increment: 1 } } }),
        ]);
      }
    }
  }

  async unsave(userId: string, kind: SavedKind, id: string): Promise<void> {
    switch (kind) {
      case 'track':
        await this.prisma.like.deleteMany({ where: { userId, trackId: id } });
        return;
      case 'album':
        await this.prisma.savedAlbum.deleteMany({ where: { userId, albumId: id } });
        return;
      case 'artist': {
        const { count } = await this.prisma.artistFollow.deleteMany({
          where: { userId, artistId: id },
        });
        if (count) {
          await this.prisma.artist.updateMany({
            where: { id, followerCount: { gt: 0 } },
            data: { followerCount: { decrement: 1 } },
          });
        }
        return;
      }
      case 'playlist': {
        const { count } = await this.prisma.savedPlaylist.deleteMany({
          where: { userId, playlistId: id },
        });
        if (count) {
          await this.prisma.playlist.updateMany({
            where: { id, followerCount: { gt: 0 } },
            data: { followerCount: { decrement: 1 } },
          });
        }
      }
    }
  }

  async contains(userId: string, kind: SavedKind, ids: string[]): Promise<ContainsResponse> {
    const where = { userId };
    switch (kind) {
      case 'track':
        return contains(
          ids,
          (
            await this.prisma.like.findMany({
              where: { ...where, trackId: { in: ids } },
              select: { trackId: true },
            })
          ).map((r) => r.trackId),
        );
      case 'album':
        return contains(
          ids,
          (
            await this.prisma.savedAlbum.findMany({
              where: { ...where, albumId: { in: ids } },
              select: { albumId: true },
            })
          ).map((r) => r.albumId),
        );
      case 'artist':
        return contains(
          ids,
          (
            await this.prisma.artistFollow.findMany({
              where: { ...where, artistId: { in: ids } },
              select: { artistId: true },
            })
          ).map((r) => r.artistId),
        );
      case 'playlist':
        return contains(
          ids,
          (
            await this.prisma.savedPlaylist.findMany({
              where: { ...where, playlistId: { in: ids } },
              select: { playlistId: true },
            })
          ).map((r) => r.playlistId),
        );
    }
  }

  private async mustExist(count: Promise<number>, what: string): Promise<void> {
    if (!(await count)) throw new NotFoundException(`${what} not found`);
  }
}
