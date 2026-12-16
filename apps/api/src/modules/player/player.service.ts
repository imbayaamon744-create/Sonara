import { Injectable } from '@nestjs/common';
import type {
  ListenInput,
  QueueStateInput,
  QueueStateResponse,
  RecentlyPlayedItem,
} from '@sonara/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { inOrder, toTrack, trackSelect } from '../catalog/catalog.mappers.js';

/** Stored in `queue_states.items` — duplicates are allowed, so the index is kept explicitly. */
interface StoredItems {
  ids: string[];
  index: number;
}

const parseItems = (raw: unknown): StoredItems => {
  if (Array.isArray(raw))
    return { ids: raw.filter((x): x is string => typeof x === 'string'), index: 0 };
  if (raw && typeof raw === 'object') {
    const o = raw as { ids?: unknown; index?: unknown };
    const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => typeof x === 'string') : [];
    const index = typeof o.index === 'number' ? o.index : 0;
    return { ids, index };
  }
  return { ids: [], index: -1 };
};

/** A play shorter than this isn't recorded (skips while browsing). */
export const MIN_LISTEN_MS = 5_000;

@Injectable()
export class PlayerService {
  constructor(private readonly prisma: PrismaService) {}

  async getQueue(userId: string): Promise<QueueStateResponse> {
    const row = await this.prisma.queueState.findUnique({ where: { userId } });
    if (!row) {
      return {
        trackIds: [],
        currentIndex: -1,
        positionMs: 0,
        shuffle: false,
        repeat: 'OFF',
        context: null,
        tracks: [],
        updatedAt: null,
      };
    }
    const items = parseItems(row.items);
    const found = await this.prisma.track.findMany({
      where: { id: { in: [...new Set(items.ids)] } },
      select: trackSelect,
    });
    const byId = new Map(found.map((t) => [t.id, toTrack(t)]));
    // Drop tracks that were deleted since, keeping the current index pointing at the same item.
    const trackIds: string[] = [];
    let currentIndex = -1;
    items.ids.forEach((tid, i) => {
      if (!byId.has(tid)) return;
      if (i === items.index) currentIndex = trackIds.length;
      trackIds.push(tid);
    });
    if (currentIndex === -1 && trackIds.length > 0) currentIndex = 0;
    return {
      trackIds,
      currentIndex,
      positionMs: currentIndex === -1 ? 0 : row.positionMs,
      shuffle: row.shuffle,
      repeat: row.repeat,
      context: row.contextType ? { type: row.contextType, id: row.contextId } : null,
      tracks: trackIds.map((tid) => byId.get(tid)!),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async saveQueue(userId: string, q: QueueStateInput): Promise<void> {
    const index = q.currentIndex < q.trackIds.length ? q.currentIndex : -1;
    const currentId = index >= 0 ? q.trackIds[index] : undefined;
    // Ignore ids that don't exist (FK on current track; keeps the stored queue clean).
    const existing = new Set(
      (
        await this.prisma.track.findMany({
          where: { id: { in: [...new Set(q.trackIds)] } },
          select: { id: true },
        })
      ).map((t) => t.id),
    );
    const ids: string[] = [];
    let newIndex = -1;
    q.trackIds.forEach((tid, i) => {
      if (!existing.has(tid)) return;
      if (i === index) newIndex = ids.length;
      ids.push(tid);
    });
    const data = {
      items: { ids, index: newIndex } satisfies StoredItems,
      currentTrackId: currentId && existing.has(currentId) ? currentId : null,
      positionMs: newIndex === -1 ? 0 : q.positionMs,
      shuffle: q.shuffle,
      repeat: q.repeat,
      contextType: q.context?.type ?? null,
      contextId: q.context?.id ?? null,
    };
    await this.prisma.queueState.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  /** Records a listen. Returns false when it was too short to count or the track is unknown. */
  async recordListen(userId: string, l: ListenInput): Promise<boolean> {
    if (l.msPlayed < MIN_LISTEN_MS && !l.completed) return false;
    const exists = await this.prisma.track.count({ where: { id: l.trackId } });
    if (!exists) return false;
    await this.prisma.listeningHistory.create({
      data: {
        userId,
        trackId: l.trackId,
        msPlayed: l.msPlayed,
        completed: l.completed,
        contextType: l.context?.type ?? null,
        contextId: l.context?.id ?? null,
      },
    });
    return true;
  }

  /** Most recent plays, one entry per track. */
  async recent(userId: string, limit: number): Promise<RecentlyPlayedItem[]> {
    const rows = await this.prisma.listeningHistory.findMany({
      where: { userId },
      orderBy: { playedAt: 'desc' },
      take: limit * 4,
      select: { trackId: true, playedAt: true, contextType: true, contextId: true },
    });
    const seen = new Set<string>();
    const unique = rows.filter((r) => !seen.has(r.trackId) && seen.add(r.trackId)).slice(0, limit);
    const tracks = await this.prisma.track.findMany({
      where: { id: { in: unique.map((r) => r.trackId) } },
      select: trackSelect,
    });
    const ordered = inOrder(
      unique.map((r) => r.trackId),
      tracks,
    );
    const byId = new Map(ordered.map((t) => [t.id, toTrack(t)]));
    return unique
      .filter((r) => byId.has(r.trackId))
      .map((r) => ({
        playedAt: r.playedAt.toISOString(),
        track: byId.get(r.trackId)!,
        context: r.contextType ? { type: r.contextType, id: r.contextId } : null,
      }));
  }
}
