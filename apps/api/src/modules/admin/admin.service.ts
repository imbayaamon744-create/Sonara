import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AUDIO_QUALITIES,
  type AdminPage,
  type AdminReport,
  type AdminStats,
  type AdminTrack,
  type AdminUser,
  type AdminUserUpdate,
  type CreateReportInput,
  type ReportStatusType,
} from '@sonara/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { SessionService } from '../auth/session.service.js';

export const ADMIN_PAGE_SIZE = 25;
const DAY = 86_400_000;

const adminUserSelect = {
  id: true,
  email: true,
  role: true,
  disabledAt: true,
  createdAt: true,
  plan: { select: { tier: true } },
  profile: { select: { displayName: true, username: true } },
} satisfies Prisma.UserSelect;

const toAdminUser = (u: Prisma.UserGetPayload<{ select: typeof adminUserSelect }>): AdminUser => ({
  id: u.id,
  email: u.email,
  displayName: u.profile?.displayName ?? u.email,
  username: u.profile?.username ?? u.id,
  role: u.role,
  plan: u.plan?.tier ?? 'FREE',
  disabled: !!u.disabledAt,
  createdAt: u.createdAt.toISOString(),
});

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly sessions: SessionService,
  ) {}

  // ── Overview ─────────────────────────────────────────────────────────────────

  async stats(): Promise<AdminStats> {
    const now = Date.now();
    const [
      users,
      premium,
      admins,
      disabled,
      newUsers,
      tracks,
      full,
      preview,
      hidden,
      artists,
      albums,
      podcasts,
      episodes,
      l24,
      l7,
      active,
      open,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { plan: { tier: 'PREMIUM' } } }),
      this.prisma.user.count({ where: { role: 'ADMIN' } }),
      this.prisma.user.count({ where: { disabledAt: { not: null } } }),
      this.prisma.user.count({ where: { createdAt: { gte: new Date(now - 7 * DAY) } } }),
      this.prisma.track.count(),
      this.prisma.track.count({ where: { streamKind: 'FULL' } }),
      this.prisma.track.count({ where: { streamKind: 'PREVIEW' } }),
      this.prisma.track.count({ where: { takenDownAt: { not: null } } }),
      this.prisma.artist.count(),
      this.prisma.album.count(),
      this.prisma.podcast.count(),
      this.prisma.episode.count(),
      this.prisma.listeningHistory.count({ where: { playedAt: { gte: new Date(now - DAY) } } }),
      this.prisma.listeningHistory.count({ where: { playedAt: { gte: new Date(now - 7 * DAY) } } }),
      this.prisma.listeningHistory
        .groupBy({ by: ['userId'], where: { playedAt: { gte: new Date(now - 7 * DAY) } } })
        .then((g) => g.length),
      this.prisma.report.count({ where: { status: 'OPEN' } }),
    ]);
    return {
      users: { total: users, premium, admins, disabled, newLast7Days: newUsers },
      catalog: {
        tracks,
        fullTracks: full,
        previewTracks: preview,
        hiddenTracks: hidden,
        artists,
        albums,
        podcasts,
        episodes,
      },
      activity: { listensLast24h: l24, listensLast7Days: l7, activeListenersLast7Days: active },
      reports: { open },
    };
  }

  // ── Users ────────────────────────────────────────────────────────────────────

  async users(q: string | undefined, page: number): Promise<AdminPage<AdminUser>> {
    const where: Prisma.UserWhereInput = q
      ? {
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { profile: { displayName: { contains: q, mode: 'insensitive' } } },
            { profile: { username: { contains: q.toLowerCase() } } },
          ],
        }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: page * ADMIN_PAGE_SIZE,
        take: ADMIN_PAGE_SIZE,
        select: adminUserSelect,
      }),
    ]);
    return {
      total,
      page,
      pageSize: ADMIN_PAGE_SIZE,
      items: rows.map(toAdminUser),
    };
  }

  async updateUser(adminId: string, id: string, input: AdminUserUpdate): Promise<AdminUser> {
    if (id === adminId && (input.role === 'USER' || input.disabled))
      throw new BadRequestException('You can’t demote or disable your own account.');
    const exists = await this.prisma.user.count({ where: { id } });
    if (!exists) throw new NotFoundException('User not found');
    const data: Prisma.UserUpdateInput = {};
    if (input.role) data.role = input.role;
    if (input.disabled !== undefined) data.disabledAt = input.disabled ? new Date() : null;
    if (input.plan) {
      const plan = await this.prisma.plan.findUnique({ where: { tier: input.plan } });
      if (!plan) throw new BadRequestException('Plans aren’t set up — run the seed first.');
      data.plan = { connect: { id: plan.id } };
    }
    await this.prisma.user.update({ where: { id }, data });
    // Disabled accounts lose their sessions now (refresh is refused from here on). Role and
    // plan changes reach the user's access token at its next refresh (≤ 15 min).
    if (input.disabled) await this.sessions.revokeAllForUser(id);
    return toAdminUser(
      await this.prisma.user.findUniqueOrThrow({ where: { id }, select: adminUserSelect }),
    );
  }

  // ── Tracks ───────────────────────────────────────────────────────────────────

  async tracks(q: string | undefined, page: number): Promise<AdminPage<AdminTrack>> {
    const where: Prisma.TrackWhereInput = q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { isrc: q.toUpperCase() },
            { artists: { some: { artist: { name: { contains: q, mode: 'insensitive' } } } } },
          ],
        }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.track.count({ where }),
      this.prisma.track.findMany({
        where,
        orderBy: [{ popularity: 'desc' }, { title: 'asc' }],
        skip: page * ADMIN_PAGE_SIZE,
        take: ADMIN_PAGE_SIZE,
        select: {
          id: true,
          title: true,
          streamKind: true,
          takenDownAt: true,
          audioSource: true,
          deezerId: true,
          spotifyId: true,
          jamendoId: true,
          audiusId: true,
          localAudioKey: true,
          album: { select: { title: true } },
          artists: { orderBy: { position: 'asc' }, select: { artist: { select: { name: true } } } },
          _count: { select: { history: true } },
        },
      }),
    ]);
    return {
      total,
      page,
      pageSize: ADMIN_PAGE_SIZE,
      items: rows.map((t) => ({
        id: t.id,
        title: t.title,
        artists: t.artists.map((a) => a.artist.name).join(', '),
        album: t.album?.title ?? null,
        streamKind: t.streamKind,
        hidden: !!t.takenDownAt,
        plays: t._count.history,
        sources: [
          t.spotifyId && 'spotify',
          t.deezerId && 'deezer',
          t.jamendoId && 'jamendo',
          t.audiusId && 'audius',
          t.localAudioKey && 'local',
        ].filter((x): x is string => !!x),
      })),
    };
  }

  async setTrackHidden(id: string, hidden: boolean): Promise<void> {
    const t = await this.prisma.track.findUnique({ where: { id }, select: { id: true } });
    if (!t) throw new NotFoundException('Track not found');
    await this.prisma.track.update({
      where: { id },
      data: { takenDownAt: hidden ? new Date() : null },
    });
    // Cached stream URLs would otherwise keep a taken-down track playable for a while.
    await this.cache.del(...AUDIO_QUALITIES.map((q) => `stream:${id}:${q}`));
  }

  // ── Reports ──────────────────────────────────────────────────────────────────

  async createReport(reporterId: string, input: CreateReportInput): Promise<void> {
    // One open report per person per item is enough.
    const dup = await this.prisma.report.findFirst({
      where: {
        reporterId,
        targetType: input.targetType,
        targetId: input.targetId,
        status: 'OPEN',
      },
      select: { id: true },
    });
    if (dup) return;
    await this.prisma.report.create({
      data: {
        reporterId,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details || null,
      },
    });
  }

  async reports(
    status: ReportStatusType | undefined,
    page: number,
  ): Promise<AdminPage<AdminReport>> {
    const where: Prisma.ReportWhereInput = status ? { status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.report.count({ where }),
      this.prisma.report.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: page * ADMIN_PAGE_SIZE,
        take: ADMIN_PAGE_SIZE,
        include: { reporter: { select: { id: true, profile: { select: { displayName: true } } } } },
      }),
    ]);
    const labels = await this.targetLabels(rows);
    return {
      total,
      page,
      pageSize: ADMIN_PAGE_SIZE,
      items: rows.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        targetLabel: labels.get(`${r.targetType}:${r.targetId}`) ?? null,
        reason: r.reason,
        details: r.details,
        status: r.status,
        reporter: r.reporter
          ? { id: r.reporter.id, displayName: r.reporter.profile?.displayName ?? 'Unknown' }
          : null,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
      })),
    };
  }

  async updateReport(adminId: string, id: string, status: ReportStatusType): Promise<void> {
    const r = await this.prisma.report.findUnique({ where: { id }, select: { id: true } });
    if (!r) throw new NotFoundException('Report not found');
    await this.prisma.report.update({
      where: { id },
      data:
        status === 'OPEN'
          ? { status, resolvedAt: null, resolvedById: null }
          : { status, resolvedAt: new Date(), resolvedById: adminId },
    });
  }

  private async targetLabels(
    rows: { targetType: string; targetId: string }[],
  ): Promise<Map<string, string>> {
    const ids = (type: string) => rows.filter((r) => r.targetType === type).map((r) => r.targetId);
    const [tracks, albums, artists, playlists, users, episodes] = await Promise.all([
      this.prisma.track.findMany({
        where: { id: { in: ids('TRACK') } },
        select: { id: true, title: true },
      }),
      this.prisma.album.findMany({
        where: { id: { in: ids('ALBUM') } },
        select: { id: true, title: true },
      }),
      this.prisma.artist.findMany({
        where: { id: { in: ids('ARTIST') } },
        select: { id: true, name: true },
      }),
      this.prisma.playlist.findMany({
        where: { id: { in: ids('PLAYLIST') } },
        select: { id: true, title: true },
      }),
      this.prisma.profile.findMany({
        where: { userId: { in: ids('USER') } },
        select: { userId: true, displayName: true },
      }),
      this.prisma.episode.findMany({
        where: { id: { in: ids('EPISODE') } },
        select: { id: true, title: true },
      }),
    ]);
    const m = new Map<string, string>();
    for (const t of tracks) m.set(`TRACK:${t.id}`, t.title);
    for (const a of albums) m.set(`ALBUM:${a.id}`, a.title);
    for (const a of artists) m.set(`ARTIST:${a.id}`, a.name);
    for (const p of playlists) m.set(`PLAYLIST:${p.id}`, p.title);
    for (const u of users) m.set(`USER:${u.userId}`, u.displayName);
    for (const e of episodes) m.set(`EPISODE:${e.id}`, e.title);
    return m;
  }
}
