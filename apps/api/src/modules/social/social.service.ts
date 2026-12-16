import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_PREFERENCES,
  SOCKET_EVENTS,
  type FriendActivity,
  type NowPlayingInput,
  type PlayContext,
  type UserRef,
} from '@sonara/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { toTrack, trackSelect } from '../catalog/catalog.mappers.js';
import { readPrefs } from '../library/profile.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

/** Clients re-send "now playing" every few minutes while playing; it expires a bit after. */
export const NOW_PLAYING_TTL_S = 6 * 60;
const ACTIVITY_WINDOW_DAYS = 7;
const MAX_FRIENDS = 200;

interface NowPlaying {
  trackId: string;
  context: PlayContext | null;
  at: string;
}

export interface FollowListItem extends UserRef {
  followedByMe: boolean;
}

const userRefSelect = {
  userId: true,
  username: true,
  displayName: true,
  avatarUrl: true,
} satisfies Prisma.ProfileSelect;
type ProfileRef = Prisma.ProfileGetPayload<{ select: typeof userRefSelect }>;
const toRef = (p: ProfileRef): UserRef => ({
  id: p.userId,
  username: p.username,
  displayName: p.displayName,
  avatarUrl: p.avatarUrl,
});

@Injectable()
export class SocialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService,
  ) {}

  // ── Follows ─────────────────────────────────────────────────────────────────

  async follow(viewerId: string, targetId: string): Promise<void> {
    if (viewerId === targetId) throw new BadRequestException('You can’t follow yourself.');
    const exists = await this.prisma.user.count({ where: { id: targetId } });
    if (!exists) throw new NotFoundException('User not found');
    await this.prisma.follow.upsert({
      where: { followerId_followingId: { followerId: viewerId, followingId: targetId } },
      create: { followerId: viewerId, followingId: targetId },
      update: {},
    });
  }

  async unfollow(viewerId: string, targetId: string): Promise<void> {
    await this.prisma.follow.deleteMany({ where: { followerId: viewerId, followingId: targetId } });
  }

  /** Followers or following of a user. Private profiles only show these to their owner. */
  async list(
    username: string,
    which: 'followers' | 'following',
    viewerId: string,
  ): Promise<FollowListItem[]> {
    const p = await this.prisma.profile.findUnique({
      where: { username: username.toLowerCase() },
      select: { userId: true, isPrivate: true },
    });
    if (!p) throw new NotFoundException('User not found');
    if (p.isPrivate && p.userId !== viewerId) return [];
    const rows = await this.prisma.follow.findMany({
      where: which === 'followers' ? { followingId: p.userId } : { followerId: p.userId },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        follower: { select: { profile: { select: userRefSelect } } },
        following: { select: { profile: { select: userRefSelect } } },
      },
    });
    const refs = rows
      .map((r) => (which === 'followers' ? r.follower : r.following).profile)
      .filter((x): x is ProfileRef => !!x)
      .map(toRef);
    const mine = new Set(
      (
        await this.prisma.follow.findMany({
          where: { followerId: viewerId, followingId: { in: refs.map((r) => r.id) } },
          select: { followingId: true },
        })
      ).map((f) => f.followingId),
    );
    return refs.map((r) => ({ ...r, followedByMe: mine.has(r.id) }));
  }

  // ── Activity ────────────────────────────────────────────────────────────────

  private async sharesActivity(userId: string): Promise<ProfileRef | null> {
    const p = await this.prisma.profile.findUnique({
      where: { userId },
      select: { ...userRefSelect, preferences: true },
    });
    if (!p) return null;
    const prefs = { ...DEFAULT_PREFERENCES, ...readPrefs(p.preferences) };
    return prefs.showListeningActivity ? p : null;
  }

  /** Marks what the user is playing now and pushes it to their followers in real time. */
  async nowPlaying(userId: string, input: NowPlayingInput): Promise<void> {
    const me = await this.sharesActivity(userId);
    if (!me) return;
    const t = await this.prisma.track.findUnique({
      where: { id: input.trackId },
      select: trackSelect,
    });
    if (!t) return;
    const np: NowPlaying = {
      trackId: t.id,
      context: input.context ?? null,
      at: new Date().toISOString(),
    };
    await this.cache.set(`np:${userId}`, np, NOW_PLAYING_TTL_S);
    const followers = await this.prisma.follow.findMany({
      where: { followingId: userId },
      select: { followerId: true },
      take: 5000,
    });
    const payload: FriendActivity = {
      user: toRef(me),
      track: toTrack(t),
      context: np.context,
      playedAt: np.at,
      live: true,
    };
    this.realtime.toUsers(
      followers.map((f) => f.followerId),
      SOCKET_EVENTS.activityUpdate,
      payload,
    );
  }

  /** What the people you follow are listening to (live first, then the last week). */
  async activity(viewerId: string): Promise<FriendActivity[]> {
    const follows = await this.prisma.follow.findMany({
      where: { followerId: viewerId },
      orderBy: { createdAt: 'desc' },
      take: MAX_FRIENDS,
      select: {
        following: { select: { profile: { select: { ...userRefSelect, preferences: true } } } },
      },
    });
    const friends = follows
      .map((f) => f.following.profile)
      .filter((p): p is NonNullable<typeof p> => !!p)
      .filter(
        (p) => ({ ...DEFAULT_PREFERENCES, ...readPrefs(p.preferences) }).showListeningActivity,
      );
    if (!friends.length) return [];

    const live = await Promise.all(
      friends.map((f) => this.cache.get<NowPlaying>(`np:${f.userId}`)),
    );
    const idle = friends.filter((_, i) => !live[i]).map((f) => f.userId);
    const since = new Date(Date.now() - ACTIVITY_WINDOW_DAYS * 86_400_000);
    const last = idle.length
      ? await this.prisma.$queryRaw<
          {
            user_id: string;
            track_id: string;
            played_at: Date;
            context_type: string | null;
            context_id: string | null;
          }[]
        >(Prisma.sql`
          SELECT DISTINCT ON (user_id) user_id, track_id, played_at, context_type, context_id
          FROM listening_history
          WHERE user_id IN (${Prisma.join(idle)}) AND played_at >= ${since}
          ORDER BY user_id, played_at DESC`)
      : [];
    const lastBy = new Map(last.map((r) => [r.user_id, r]));

    const entries = friends.flatMap((f, i) => {
      const np = live[i];
      if (np) return [{ f, trackId: np.trackId, context: np.context, at: np.at, live: true }];
      const r = lastBy.get(f.userId);
      if (!r) return [];
      const context = r.context_type
        ? ({ type: r.context_type, id: r.context_id } as PlayContext)
        : null;
      return [{ f, trackId: r.track_id, context, at: r.played_at.toISOString(), live: false }];
    });
    const tracks = await this.prisma.track.findMany({
      where: { id: { in: [...new Set(entries.map((e) => e.trackId))] } },
      select: trackSelect,
    });
    const byId = new Map(tracks.map((t) => [t.id, toTrack(t)]));
    return entries
      .flatMap((e) => {
        const track = byId.get(e.trackId);
        return track
          ? [{ user: toRef(e.f), track, context: e.context, playedAt: e.at, live: e.live }]
          : [];
      })
      .sort((a, b) => Number(b.live) - Number(a.live) || b.playedAt.localeCompare(a.playedAt));
  }
}
