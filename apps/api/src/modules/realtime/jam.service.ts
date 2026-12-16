import { randomInt } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  SOCKET_EVENTS,
  type CreateJamInput,
  type JamControl,
  type JamMember,
  type JamState,
} from '@sonara/shared';
import type { Redis } from 'ioredis';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.module.js';
import { inOrder, toTrack, trackSelect } from '../catalog/catalog.mappers.js';
import { jamRoom, RealtimeService } from './realtime.service.js';

/** What's persisted per Jam (Redis JSON, or memory without Redis). */
export interface StoredJam {
  code: string;
  hostId: string;
  memberIds: string[];
  trackIds: string[];
  index: number;
  isPlaying: boolean;
  positionMs: number;
  updatedAt: number;
  version: number;
}

export const MAX_JAM_MEMBERS = 32;
export const MAX_JAM_QUEUE = 500;
/** Jams are dropped after this long without any change. */
const TTL_S = 12 * 3600;
/** "Previous" restarts the song instead after this much playback. */
const RESTART_AFTER_MS = 3000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

const key = (code: string) => `sonara:jam:${code}`;
const hostKey = (userId: string) => `sonara:jam-host:${userId}`;

export function currentPosition(j: StoredJam, now = Date.now()): number {
  return j.isPlaying ? j.positionMs + Math.max(0, now - j.updatedAt) : j.positionMs;
}

/** Applies a control action; returns null when it doesn't change anything (stale/no-op). */
export function applyControl(j: StoredJam, c: JamControl, now = Date.now()): StoredJam | null {
  const pos = currentPosition(j, now);
  const base = { ...j, updatedAt: now, version: j.version + 1 };
  switch (c.action) {
    case 'play':
      if (j.index < 0 || !j.trackIds.length) return null;
      return { ...base, isPlaying: true, positionMs: c.positionMs ?? pos };
    case 'pause':
      return { ...base, isPlaying: false, positionMs: c.positionMs ?? pos };
    case 'seek':
      return { ...base, positionMs: c.positionMs };
    case 'jump':
      if (c.index >= j.trackIds.length) return null;
      return { ...base, index: c.index, positionMs: 0, isPlaying: true };
    case 'next': {
      // Several clients may report the same "track ended" — only the first one counts.
      if (c.fromIndex !== undefined && c.fromIndex !== j.index) return null;
      const n = j.index + 1;
      if (n >= j.trackIds.length) return { ...base, positionMs: 0, isPlaying: false };
      return { ...base, index: n, positionMs: 0 };
    }
    case 'prev':
      if (pos > RESTART_AFTER_MS || j.index <= 0) return { ...base, positionMs: 0 };
      return { ...base, index: j.index - 1, positionMs: 0 };
  }
}

/**
 * Jam sessions: one shared queue + transport state that every member's player follows.
 * State lives in Redis so any API instance can serve any member; broadcasts go through the
 * Socket.IO Redis adapter.
 */
@Injectable()
export class JamService implements OnModuleDestroy {
  private readonly memory = new Map<string, { value: string; expires: number }>();
  /** Serialises read-modify-writes within this instance (WATCH is per connection). */
  private queue: Promise<unknown> = Promise.resolve();
  /** Dedicated connection for WATCH/MULTI so other commands can't interleave with them. */
  private txClient: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleDestroy(): void {
    this.txClient?.disconnect();
  }

  private tx(): Redis | null {
    if (!this.redis.client) return null;
    this.txClient ??= this.redis.client.duplicate();
    return this.txClient;
  }

  // ── Storage ──────────────────────────────────────────────────────────────────

  private async read(code: string): Promise<StoredJam | null> {
    const raw = this.redis.client ? await this.redis.client.get(key(code)) : this.memGet(key(code));
    return raw ? (JSON.parse(raw) as StoredJam) : null;
  }

  private async write(j: StoredJam): Promise<void> {
    const raw = JSON.stringify(j);
    if (this.redis.client) {
      await this.redis.client
        .multi()
        .set(key(j.code), raw, 'EX', TTL_S)
        .set(hostKey(j.hostId), j.code, 'EX', TTL_S)
        .exec();
    } else {
      this.memSet(key(j.code), raw);
      this.memSet(hostKey(j.hostId), j.code);
    }
  }

  private async drop(j: StoredJam): Promise<void> {
    if (this.redis.client) await this.redis.client.del(key(j.code), hostKey(j.hostId));
    else {
      this.memory.delete(key(j.code));
      this.memory.delete(hostKey(j.hostId));
    }
  }

  private async hostedBy(userId: string): Promise<string | null> {
    return this.redis.client
      ? this.redis.client.get(hostKey(userId))
      : this.memGet(hostKey(userId));
  }

  private memGet(k: string): string | null {
    const e = this.memory.get(k);
    if (!e || e.expires < Date.now()) return null;
    return e.value;
  }

  private memSet(k: string, value: string): void {
    this.memory.set(k, { value, expires: Date.now() + TTL_S * 1000 });
  }

  /**
   * Read-modify-write of one Jam. Serialised inside this instance; across instances Redis
   * WATCH aborts the transaction if another instance changed the Jam, and we retry.
   */
  private update(code: string, fn: (j: StoredJam) => StoredJam | null): Promise<StoredJam | null> {
    const run = this.queue.then(async () => {
      const client = this.tx();
      for (let attempt = 0; attempt < 5; attempt++) {
        if (client) await client.watch(key(code));
        const raw = client ? await client.get(key(code)) : this.memGet(key(code));
        const j = raw ? (JSON.parse(raw) as StoredJam) : null;
        let next: StoredJam | null;
        try {
          if (!j)
            throw new NotFoundException({ code: 'JAM_NOT_FOUND', message: 'This Jam has ended.' });
          next = fn(j);
        } catch (e) {
          if (client) await client.unwatch();
          throw e;
        }
        if (!next) {
          if (client) await client.unwatch();
          return null;
        }
        if (!client) {
          await this.write(next);
          return next;
        }
        const ok = await client
          .multi()
          .set(key(code), JSON.stringify(next), 'EX', TTL_S)
          .set(hostKey(next.hostId), code, 'EX', TTL_S)
          .exec();
        if (ok) return next; // null → changed elsewhere meanwhile; retry on fresh state
      }
      throw new Error('Jam is busy — try again.');
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  // ── Operations ───────────────────────────────────────────────────────────────

  async create(hostId: string, input: CreateJamInput): Promise<JamState> {
    // One Jam per host: starting again ends the previous one.
    const existing = await this.hostedBy(hostId);
    if (existing) await this.end(existing, hostId).catch(() => undefined);

    const trackIds = await this.validTracks(input.trackIds ?? []);
    const index = trackIds.length ? Math.min(input.index ?? 0, trackIds.length - 1) : -1;
    let code = '';
    for (let i = 0; i < 10; i++) {
      code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(
        '',
      );
      if (!(await this.read(code))) break;
    }
    const j: StoredJam = {
      code,
      hostId,
      memberIds: [hostId],
      trackIds,
      index,
      isPlaying: index >= 0 && !!input.isPlaying,
      positionMs: index >= 0 ? (input.positionMs ?? 0) : 0,
      updatedAt: Date.now(),
      version: 1,
    };
    await this.write(j);
    return this.view(j);
  }

  async get(code: string): Promise<JamState> {
    const j = await this.read(code);
    if (!j) throw new NotFoundException({ code: 'JAM_NOT_FOUND', message: 'This Jam has ended.' });
    return this.view(j);
  }

  async mine(userId: string): Promise<JamState | null> {
    const code = await this.hostedBy(userId);
    const j = code ? await this.read(code) : null;
    return j ? this.view(j) : null;
  }

  async join(code: string, userId: string): Promise<JamState> {
    const j = await this.update(code, (cur) => {
      if (cur.memberIds.includes(userId)) return null;
      if (cur.memberIds.length >= MAX_JAM_MEMBERS)
        throw new ForbiddenException({ code: 'JAM_FULL', message: 'This Jam is full.' });
      return { ...cur, memberIds: [...cur.memberIds, userId], version: cur.version + 1 };
    });
    return j ? this.broadcast(j) : this.get(code);
  }

  async leave(code: string, userId: string): Promise<void> {
    const cur = await this.read(code);
    if (!cur) return;
    if (cur.hostId === userId) return this.end(code, userId);
    const j = await this.update(code, (c) =>
      c.memberIds.includes(userId)
        ? { ...c, memberIds: c.memberIds.filter((m) => m !== userId), version: c.version + 1 }
        : null,
    ).catch(() => null);
    if (j) await this.broadcast(j);
  }

  async end(code: string, userId: string): Promise<void> {
    const j = await this.read(code);
    if (!j) return;
    if (j.hostId !== userId)
      throw new ForbiddenException({
        code: 'NOT_JAM_HOST',
        message: 'Only the host can end the Jam.',
      });
    await this.drop(j);
    this.realtime.toRoom(jamRoom(code), SOCKET_EVENTS.jamEnded, { code });
    this.realtime.server?.in(jamRoom(code)).socketsLeave(jamRoom(code));
  }

  async control(code: string, userId: string, c: JamControl): Promise<JamState | null> {
    const j = await this.update(code, (cur) => {
      this.assertMember(cur, userId);
      return applyControl(cur, c);
    });
    return j ? this.broadcast(j) : null;
  }

  async addTracks(code: string, userId: string, ids: string[]): Promise<JamState | null> {
    const valid = await this.validTracks(ids);
    if (!valid.length) return null;
    const j = await this.update(code, (cur) => {
      this.assertMember(cur, userId);
      const room = MAX_JAM_QUEUE - cur.trackIds.length;
      if (room <= 0) return null;
      const trackIds = [...cur.trackIds, ...valid.slice(0, room)];
      // An empty Jam starts at the first added song (paused until someone presses play).
      const index = cur.index < 0 ? 0 : cur.index;
      return { ...cur, trackIds, index, version: cur.version + 1, updatedAt: Date.now() };
    });
    return j ? this.broadcast(j) : null;
  }

  isMember(j: JamState, userId: string): boolean {
    return j.members.some((m) => m.id === userId);
  }

  private assertMember(j: StoredJam, userId: string): void {
    if (!j.memberIds.includes(userId))
      throw new ForbiddenException({ code: 'NOT_IN_JAM', message: 'Join the Jam first.' });
  }

  private async validTracks(ids: readonly string[]): Promise<string[]> {
    if (!ids.length) return [];
    const found = await this.prisma.track.findMany({
      where: { id: { in: [...new Set(ids)] }, streamKind: { not: 'NONE' }, takenDownAt: null },
      select: { id: true },
    });
    const ok = new Set(found.map((t) => t.id));
    return ids.filter((id) => ok.has(id)).slice(0, MAX_JAM_QUEUE);
  }

  private async broadcast(j: StoredJam): Promise<JamState> {
    const state = await this.view(j);
    this.realtime.toRoom(jamRoom(j.code), SOCKET_EVENTS.jamState, state);
    return state;
  }

  async view(j: StoredJam): Promise<JamState> {
    const [profiles, tracks] = await Promise.all([
      this.prisma.profile.findMany({
        where: { userId: { in: j.memberIds } },
        select: { userId: true, username: true, displayName: true, avatarUrl: true },
      }),
      this.prisma.track.findMany({
        where: { id: { in: [...new Set(j.trackIds)] } },
        select: trackSelect,
      }),
    ]);
    const byTrack = new Map(tracks.map((t) => [t.id, toTrack(t)]));
    const members: JamMember[] = inOrder(
      j.memberIds,
      profiles.map((p) => ({ ...p, id: p.userId })),
    ).map((p) => ({
      id: p.id,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      isHost: p.id === j.hostId,
    }));
    return {
      code: j.code,
      hostId: j.hostId,
      members,
      tracks: j.trackIds.flatMap((id) => {
        const t = byTrack.get(id);
        return t ? [t] : [];
      }),
      index: j.index,
      isPlaying: j.isPlaying,
      positionMs: j.positionMs,
      updatedAt: j.updatedAt,
      serverNow: Date.now(),
      version: j.version,
    };
  }
}
