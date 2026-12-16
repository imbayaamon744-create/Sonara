import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { RedisService } from '../redis/redis.module.js';

const PREFIX = 'sonara:cache:';
const MEMORY_MAX_ENTRIES = 2_000;

/**
 * JSON cache. Uses Redis when configured (shared across instances); otherwise a bounded
 * in-process map. Cache failures never fail the request — they degrade to a miss.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly memory = new Map<string, { value: string; expires: number }>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(private readonly redis: RedisService) {}

  async get<T>(key: string): Promise<T | undefined> {
    const raw = await this.getRaw(PREFIX + key);
    if (raw == null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (value === undefined) return;
    const raw = JSON.stringify(value);
    const k = PREFIX + key;
    if (this.redis.client) {
      try {
        await this.redis.client.set(k, raw, 'EX', Math.max(1, Math.round(ttlSeconds)));
        return;
      } catch (e) {
        this.logger.warn(`cache set failed: ${(e as Error).message}`);
      }
    }
    if (this.memory.size >= MEMORY_MAX_ENTRIES) {
      const oldest = this.memory.keys().next().value;
      if (oldest !== undefined) this.memory.delete(oldest);
    }
    this.memory.set(k, { value: raw, expires: Date.now() + ttlSeconds * 1000 });
  }

  async del(...keys: string[]): Promise<void> {
    const ks = keys.map((k) => PREFIX + k);
    for (const k of ks) this.memory.delete(k);
    if (this.redis.client && ks.length) await this.redis.client.del(...ks).catch(() => undefined);
  }

  /**
   * Read-through cache with request coalescing: concurrent misses for the same key share
   * one loader call. `null` results are cached too (negative caching) unless `cacheNull` is false.
   */
  async wrap<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
    cacheNull = true,
  ): Promise<T> {
    const hit = await this.get<T>(key);
    if (hit !== undefined) return hit;
    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;
    const p = (async () => {
      try {
        const value = await loader();
        if (value !== undefined && (cacheNull || value !== null))
          await this.set(key, value, ttlSeconds);
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  private async getRaw(k: string): Promise<string | null> {
    if (this.redis.client) {
      try {
        return await this.redis.client.get(k);
      } catch {
        /* fall through to memory */
      }
    }
    const e = this.memory.get(k);
    if (!e) return null;
    if (e.expires <= Date.now()) {
      this.memory.delete(k);
      return null;
    }
    return e.value;
  }
}

@Global()
@Module({ providers: [CacheService], exports: [CacheService] })
export class CacheModule {}
