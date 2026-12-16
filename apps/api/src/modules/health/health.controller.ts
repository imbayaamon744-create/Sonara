import { Controller, Get, Inject } from '@nestjs/common';
import type { HealthStatus } from '@sonara/shared';
import { FEATURES } from '../../config/config.module.js';
import type { FeatureFlags } from '../../config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

const VERSION = process.env.npm_package_version ?? '0.1.0';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(FEATURES) private readonly features: FeatureFlags,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async check(): Promise<HealthStatus> {
    const checks: HealthStatus['checks'] = {};
    for (const [name, enabled] of Object.entries(this.features)) {
      checks[name] = enabled ? 'up' : 'disabled';
    }
    if (this.features.database) {
      checks.database = (await this.prisma.ping()) ? 'up' : 'down';
    }
    // Redis connectivity is checked once the Redis module lands (auth/caching phase).
    const down = Object.values(checks).includes('down');
    return {
      status: down ? 'degraded' : 'ok',
      version: VERSION,
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    };
  }
}
