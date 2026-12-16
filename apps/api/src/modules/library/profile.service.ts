import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_PREFERENCES,
  preferencesSchema,
  type Preferences,
  type PublicProfile,
  type UpdateProfileInput,
} from '@sonara/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { artistSelect, playlistSelect, toArtist, toPlaylist } from '../catalog/catalog.mappers.js';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async publicProfile(username: string, viewerId: string): Promise<PublicProfile> {
    const p = await this.prisma.profile.findUnique({
      where: { username },
      select: {
        userId: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        bio: true,
        isPrivate: true,
        preferences: true,
        user: { select: { disabledAt: true } },
      },
    });
    if (!p || p.user.disabledAt) throw new NotFoundException('Profile not found');
    const isMe = p.userId === viewerId;
    const [followerCount, followingCount, followed] = await Promise.all([
      this.prisma.follow.count({ where: { followingId: p.userId } }),
      this.prisma.follow.count({ where: { followerId: p.userId } }),
      isMe
        ? Promise.resolve(null)
        : this.prisma.follow.findUnique({
            where: { followerId_followingId: { followerId: viewerId, followingId: p.userId } },
          }),
    ]);
    const visible = isMe || !p.isPrivate;
    const prefs = { ...DEFAULT_PREFERENCES, ...readPrefs(p.preferences) };
    const [playlists, topArtists] = visible
      ? await Promise.all([
          this.prisma.playlist.findMany({
            where: { ownerId: p.userId, kind: 'USER', ...(isMe ? {} : { isPublic: true }) },
            orderBy: { updatedAt: 'desc' },
            take: 50,
            select: playlistSelect,
          }),
          isMe || prefs.showRecentlyPlayed ? this.topArtists(p.userId) : Promise.resolve([]),
        ])
      : [[], []];
    return {
      id: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      bio: visible ? p.bio : null,
      isPrivate: p.isPrivate,
      isMe,
      followerCount,
      followingCount,
      followedByMe: !!followed,
      playlists: playlists.map(toPlaylist),
      topArtists: topArtists.map(toArtist),
    };
  }

  private async topArtists(userId: string) {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT ta.artist_id AS id
      FROM listening_history h
      JOIN track_artists ta ON ta.track_id = h.track_id AND ta.position = 0
      WHERE h.user_id = ${userId} AND h.played_at > now() - interval '30 days'
      GROUP BY ta.artist_id ORDER BY COUNT(*) DESC LIMIT 10`;
    const artists = await this.prisma.artist.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      select: artistSelect,
    });
    const byId = new Map(artists.map((a) => [a.id, a]));
    return rows.map((r) => byId.get(r.id)).filter((a): a is NonNullable<typeof a> => !!a);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<void> {
    await this.prisma.profile.update({ where: { userId }, data: input });
  }

  async preferences(userId: string): Promise<Required<Preferences>> {
    const p = await this.prisma.profile.findUnique({
      where: { userId },
      select: { preferences: true },
    });
    return { ...DEFAULT_PREFERENCES, ...readPrefs(p?.preferences) };
  }

  async updatePreferences(userId: string, input: Preferences): Promise<Required<Preferences>> {
    const current = await this.preferences(userId);
    const next = { ...current, ...input };
    await this.prisma.profile.update({
      where: { userId },
      data: { preferences: next },
    });
    return next;
  }
}

/** Stored JSON may be older/partial — keep only valid known keys. */
export function readPrefs(raw: unknown): Preferences {
  const parsed = preferencesSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  let out: Preferences = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const one = preferencesSchema.safeParse({ [k]: v });
      if (one.success) out = { ...out, ...one.data };
    }
  }
  return out;
}
