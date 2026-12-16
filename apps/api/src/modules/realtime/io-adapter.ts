import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

/**
 * Socket.IO on the API's HTTP server. Browsers always send `Origin` on the WebSocket/polling
 * handshake, so the CORS allowlist is enforced there too (prevents cross-site WebSocket
 * hijacking with the user's cookies). With Redis configured, the Redis adapter relays
 * broadcasts between API instances.
 */
export class SonaraIoAdapter extends IoAdapter {
  private readonly clients: Redis[] = [];

  constructor(
    app: INestApplicationContext,
    private readonly origins: ReadonlySet<string>,
    private readonly redis: Redis | null,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const allowed = (origin: string | undefined) => !origin || this.origins.has(origin);
    const server = super.createIOServer(port, {
      ...options,
      path: '/socket.io',
      serveClient: false,
      // Jam events are tiny; refuse oversized frames early.
      maxHttpBufferSize: 64 * 1024,
      cors: { origin: (o, cb) => cb(null, allowed(o)), credentials: true },
      allowRequest: (req, cb) => cb(null, allowed(req.headers.origin)),
      connectionStateRecovery: { maxDisconnectionDuration: 60_000 },
    } as ServerOptions);
    if (this.redis) {
      const pub = this.redis.duplicate();
      const sub = this.redis.duplicate();
      this.clients.push(pub, sub);
      server.adapter(createAdapter(pub, sub, { key: 'sonara:io' }));
    }
    return server;
  }

  override async close(server: Server): Promise<void> {
    await super.close(server);
    for (const c of this.clients.splice(0)) c.disconnect();
  }
}
