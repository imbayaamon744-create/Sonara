import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';
import { PrismaClient } from '../../generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { loadCa } from './create-client.js';
import { pgPoolConfig } from './pg-config.js';

/**
 * Prisma client for the API. When DATABASE_URL is missing (early local dev) the service
 * still constructs but reports `enabled = false`, and the app boots without a database.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  readonly enabled: boolean;

  constructor(@Inject(ENV) private readonly env: Env) {
    const url = env.DATABASE_URL ?? 'postgresql://disabled@localhost:1/disabled';
    super({
      adapter: new PrismaPg(pgPoolConfig(url, loadCa(env.DATABASE_SSL_CA), env.DATABASE_POOL_MAX)),
    });
    this.enabled = !!env.DATABASE_URL;
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled) {
      this.logger.warn('DATABASE_URL not set — database features are disabled.');
      return;
    }
    try {
      await this.$connect();
    } catch (err) {
      if (this.env.NODE_ENV === 'production') throw err;
      this.logger.error(`Could not connect to the database: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.enabled) await this.$disconnect();
  }

  /** Lightweight liveness probe used by /health. */
  async ping(timeoutMs = 3_000): Promise<boolean> {
    if (!this.enabled) return false;
    try {
      await Promise.race([
        this.$queryRaw`SELECT 1`,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
      ]);
      return true;
    } catch {
      return false;
    }
  }
}
