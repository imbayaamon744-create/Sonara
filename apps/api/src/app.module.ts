import { Module, type DynamicModule } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ConfigModule } from './config/config.module.js';
import type { Env, Secrets } from './config/env.js';
import { PrismaModule } from './infra/prisma/prisma.module.js';
import { RedisModule } from './infra/redis/redis.module.js';
import { CacheModule } from './infra/cache/cache.service.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { PlayerModule } from './modules/player/player.module.js';
import { LibraryModule } from './modules/library/library.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { LyricsModule } from './modules/lyrics/lyrics.module.js';
import { PodcastsModule } from './modules/podcasts/podcasts.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { SocialModule } from './modules/social/social.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { WrappedModule } from './modules/wrapped/wrapped.module.js';

@Module({})
export class AppModule {
  /** `redis` is shared with the rate limiter; `null` disables Redis-backed features. */
  static forRoot(env: Env, secrets: Secrets, redis: Redis | null): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(env, secrets),
        PrismaModule,
        RedisModule.forRoot(env, redis),
        CacheModule,
        AuthModule,
        CatalogModule,
        SearchModule,
        PlayerModule,
        LibraryModule,
        RealtimeModule,
        SocialModule,
        AdminModule,
        WrappedModule,
        LyricsModule,
        PodcastsModule,
        HealthModule,
      ],
    };
  }
}
