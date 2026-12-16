import { io, type Socket } from 'socket.io-client';
import { AUTH_ERROR_CODES } from '@sonara/shared';
import { refreshSession } from './api';
import { env } from './env';

/** Acknowledgement shape for every client → server event. */
export type Ack<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

let socket: Socket | null = null;
let users = 0;

/**
 * The shared Socket.IO connection (friend activity + Jam). Opened while at least one signed-in
 * consumer holds it; authenticated with the access cookie, refreshed on "token expired".
 */
export function acquireSocket(): Socket {
  users++;
  if (socket) return socket;
  const s = io(env.wsUrl, {
    path: '/socket.io',
    withCredentials: true,
    // WebSocket first; long-polling only as a fallback for restrictive networks.
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 10_000,
  });
  let refreshing = false;
  s.on('connect_error', (err: Error & { data?: { code?: string } }) => {
    const code = err.data?.code;
    if (
      (code === AUTH_ERROR_CODES.tokenExpired || code === AUTH_ERROR_CODES.unauthenticated) &&
      !refreshing
    ) {
      refreshing = true;
      void refreshSession()
        .then((ok) => {
          if (ok) s.connect();
        })
        .finally(() => (refreshing = false));
    }
  });
  socket = s;
  return s;
}

export function releaseSocket(): void {
  users = Math.max(0, users - 1);
  if (users === 0 && socket) {
    socket.disconnect();
    socket = null;
  }
}

/** Emits with an acknowledgement and a timeout; never throws. */
export async function emitAck<T>(s: Socket, event: string, body?: unknown): Promise<Ack<T>> {
  try {
    return (await s.timeout(8000).emitWithAck(event, body)) as Ack<T>;
  } catch {
    return {
      ok: false,
      code: 'TIMEOUT',
      message: 'No response from the server. Check your connection.',
    };
  }
}
