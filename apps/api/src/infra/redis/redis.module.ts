import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import type { Env } from '../../config/env.js';

export const REDIS = Symbol('REDIS');

/** Wraps the shared ioredis client (or null when REDIS_URL is not configured). */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(REDIS) readonly client: Redis | null) {
    if (!client)
      this.logger.warn('REDIS_URL not set — using in-memory fallbacks (single instance only).');
  }

  get enabled(): boolean {
    return this.client != null;
  }

  async ping(timeoutMs = 3_000): Promise<boolean> {
    if (!this.client) return false;
    try {
      const res = await Promise.race([
        this.client.ping(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), timeoutMs),
        ),
      ]);
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  onModuleDestroy(): void {
    this.client?.disconnect();
  }
}

export function createRedisClient(url: string): Redis {
  return new Redis(url, {
    // Fail fast per command instead of queueing forever when Redis is unreachable.
    maxRetriesPerRequest: 2,
    enableOfflineQueue: true,
    connectTimeout: 10_000,
    lazyConnect: false,
    // Upstash closes idle TLS connections; reconnect transparently with backoff.
    retryStrategy: (times) => Math.min(times * 200, 5_000),
  });
}

@Global()
@Module({})
export class RedisModule {
  /** `client` lets tests inject a mock; otherwise one is created from REDIS_URL. */
  static forRoot(env: Env, client?: Redis | null): DynamicModule {
    const instance =
      client !== undefined ? client : env.REDIS_URL ? createRedisClient(env.REDIS_URL) : null;
    return {
      module: RedisModule,
      providers: [{ provide: REDIS, useValue: instance }, RedisService],
      exports: [REDIS, RedisService],
    };
  }
}
