import { Controller, Get, Inject } from '@nestjs/common';
import type { HealthStatus } from '@sonara/shared';
import { Public } from '../../common/decorators.js';
import { FEATURES } from '../../config/config.module.js';
import type { FeatureFlags } from '../../config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.module.js';
import { ProviderRegistry } from '../catalog/provider-registry.js';

const VERSION = process.env.npm_package_version ?? '0.1.0';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(FEATURES) private readonly features: FeatureFlags,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly providers: ProviderRegistry,
  ) {}

  @Get()
  async check(): Promise<HealthStatus> {
    // Live checks only — never report "up" just because a key is configured.
    const [db, redis, providers] = await Promise.all([
      this.features.database ? this.prisma.ping() : Promise.resolve(null),
      this.redis.enabled ? this.redis.ping() : Promise.resolve(null),
      this.providers.healthChecks(),
    ]);
    const checks: HealthStatus['checks'] = {
      database: db === null ? 'disabled' : db ? 'up' : 'down',
      redis: redis === null ? 'disabled' : redis ? 'up' : 'down',
      googleOAuth: this.features.googleOAuth ? 'up' : 'disabled',
      ...providers,
    };
    const down = checks.database === 'down' || checks.redis === 'down';
    return {
      status: down ? 'degraded' : 'ok',
      version: VERSION,
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    };
  }
}
