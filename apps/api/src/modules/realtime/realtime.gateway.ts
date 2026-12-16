import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayInit,
} from '@nestjs/websockets';
import {
  AUTH_ERROR_CODES,
  jamControlSchema,
  jamJoinSchema,
  jamQueueSchema,
  SOCKET_EVENTS,
  type JamState,
} from '@sonara/shared';
import type { Server, Socket } from 'socket.io';
import type { z } from 'zod';
import { ACCESS_COOKIE, type AuthPrincipal } from '../auth/auth.types.js';
import { TokenService } from '../auth/token.service.js';
import { JamService } from './jam.service.js';
import { jamRoom, RealtimeService, userRoom } from './realtime.service.js';

interface SocketData {
  user: AuthPrincipal;
  jam?: string;
  /** Token bucket for client → server events (see `throttled`). */
  bucket?: { tokens: number; at: number };
}
type AppSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

/** Acknowledgement payload for every client → server event. */
export type Ack<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Per connection: bursts of 30 events, refilling at 10 per second (seek scrubbing fits). */
export const SOCKET_BURST = 30;
const REFILL_PER_MS = 10 / 1000;
const RATE_LIMITED: Ack<never> = {
  ok: false,
  code: 'RATE_LIMITED',
  message: 'Slow down a little and try again.',
};

function throttled(data: SocketData, now = Date.now()): boolean {
  const b = (data.bucket ??= { tokens: SOCKET_BURST, at: now });
  b.tokens = Math.min(SOCKET_BURST, b.tokens + (now - b.at) * REFILL_PER_MS);
  b.at = now;
  if (b.tokens < 1) return true;
  b.tokens -= 1;
  return false;
}

function fail(e: unknown): Ack<never> {
  const res = (e as { getResponse?: () => unknown }).getResponse?.();
  if (res && typeof res === 'object') {
    const r = res as { code?: string; message?: string };
    return { ok: false, code: r.code ?? 'ERROR', message: r.message ?? 'Something went wrong.' };
  }
  return { ok: false, code: 'ERROR', message: (e as Error).message || 'Something went wrong.' };
}

function parse<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (!r.success) {
    const err = new Error(r.error.issues[0]?.message ?? 'Invalid request') as Error & {
      getResponse: () => unknown;
    };
    err.getResponse = () => ({ code: 'VALIDATION', message: err.message });
    throw err;
  }
  return r.data;
}

/**
 * One Socket.IO connection per signed-in tab: personal room `user:<id>` (friend activity) plus
 * at most one Jam room. Authenticated with the same access-token cookie as the REST API.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server!: Server;

  constructor(
    private readonly tokens: TokenService,
    private readonly realtime: RealtimeService,
    private readonly jams: JamService,
  ) {}

  afterInit(server: Server): void {
    this.realtime.server = server;
    server.use((socket, next) => {
      const s = socket as unknown as AppSocket;
      const header = s.handshake.headers.authorization;
      const token =
        readCookie(s.handshake.headers.cookie, ACCESS_COOKIE) ??
        (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
      if (!token) {
        next(
          Object.assign(new Error('Not signed in'), {
            data: { code: AUTH_ERROR_CODES.unauthenticated },
          }),
        );
        return;
      }
      this.tokens.verifyAccess(token).then(
        (user) => {
          s.data.user = user;
          next();
        },
        () =>
          next(
            Object.assign(new Error('Session expired'), {
              data: { code: AUTH_ERROR_CODES.tokenExpired },
            }),
          ),
      );
    });
  }

  async handleConnection(socket: AppSocket): Promise<void> {
    await socket.join(userRoom(socket.data.user.userId));
    socket.on('disconnecting', () => void this.onDisconnecting(socket));
  }

  private async onDisconnecting(socket: AppSocket): Promise<void> {
    const code = socket.data.jam;
    if (!code) return;
    const { userId } = socket.data.user;
    // Only leave when this was the member's last tab in the Jam. The host stays (a reload or a
    // flaky connection shouldn't end the Jam); hosts end it explicitly.
    const others = (await this.server.in(jamRoom(code)).fetchSockets()).filter(
      (s) => s.id !== socket.id && (s.data as SocketData).user.userId === userId,
    );
    if (others.length) return;
    const state = await this.jams.get(code).catch(() => null);
    if (state && state.hostId !== userId)
      await this.jams.leave(code, userId).catch(() => undefined);
  }

  @SubscribeMessage(SOCKET_EVENTS.jamJoin)
  async join(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<JamState>> {
    if (throttled(socket.data)) return RATE_LIMITED;
    try {
      const { code } = parse(jamJoinSchema, body);
      const { userId } = socket.data.user;
      if (socket.data.jam && socket.data.jam !== code) {
        await socket.leave(jamRoom(socket.data.jam));
        await this.jams.leave(socket.data.jam, userId).catch(() => undefined);
      }
      const state = await this.jams.join(code, userId);
      socket.data.jam = code;
      await socket.join(jamRoom(code));
      return { ok: true, data: state };
    } catch (e) {
      return fail(e);
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.jamLeave)
  async leave(@ConnectedSocket() socket: AppSocket): Promise<Ack<null>> {
    if (throttled(socket.data)) return RATE_LIMITED;
    try {
      const code = socket.data.jam;
      if (code) {
        socket.data.jam = undefined;
        await socket.leave(jamRoom(code));
        await this.jams.leave(code, socket.data.user.userId);
      }
      return { ok: true, data: null };
    } catch (e) {
      return fail(e);
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.jamControl)
  async control(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<JamState | null>> {
    if (throttled(socket.data)) return RATE_LIMITED;
    try {
      const code = this.requireJam(socket);
      const c = parse(jamControlSchema, body);
      return { ok: true, data: await this.jams.control(code, socket.data.user.userId, c) };
    } catch (e) {
      return fail(e);
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.jamQueueUpdate)
  async queue(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<JamState | null>> {
    if (throttled(socket.data)) return RATE_LIMITED;
    try {
      const code = this.requireJam(socket);
      const { trackIds } = parse(jamQueueSchema, body);
      return { ok: true, data: await this.jams.addTracks(code, socket.data.user.userId, trackIds) };
    } catch (e) {
      return fail(e);
    }
  }

  private requireJam(socket: AppSocket): string {
    const code = socket.data.jam;
    if (!code) {
      const err = new Error('Join the Jam first.') as Error & { getResponse: () => unknown };
      err.getResponse = () => ({ code: 'NOT_IN_JAM', message: err.message });
      throw err;
    }
    return code;
  }
}
