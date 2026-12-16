import 'reflect-metadata';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AUTH_ERROR_CODES } from '@sonara/shared';
import type { Redis } from 'ioredis';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { randomSecrets } from './config/config.module.js';
import type { Env } from './config/env.js';
import { createRedisClient } from './infra/redis/redis.module.js';
import { SonaraIoAdapter } from './modules/realtime/io-adapter.js';

export interface CreateAppOptions {
  /** Inject a Redis client (tests) or `null` to run without Redis. Defaults to REDIS_URL. */
  redis?: Redis | null;
}

export async function createApp(
  env: Env,
  opts: CreateAppOptions = {},
): Promise<NestFastifyApplication> {
  const secrets = randomSecrets(env);
  const redis =
    opts.redis !== undefined ? opts.redis : env.REDIS_URL ? createRedisClient(env.REDIS_URL) : null;

  const adapter = new FastifyAdapter({
    trustProxy: true,
    bodyLimit: 1_048_576,
    logger: env.NODE_ENV === 'test' ? false : { level: env.LOG_LEVEL },
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(env, secrets, redis),
    adapter,
    {
      logger: env.NODE_ENV === 'test' ? false : ['error', 'warn', 'log'],
      // Throw startup errors (e.g. DI misconfiguration) instead of calling process.abort().
      abortOnError: false,
    },
  );

  await app.register(helmet, {
    // The API only serves JSON; a locked-down CSP is safe here.
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  const allowed = new Set(env.WEB_ORIGINS);
  await app.register(cors, {
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Requested-With'],
    maxAge: 600,
    origin: (origin, cb) => {
      // Same-origin / server-to-server requests have no Origin header.
      if (!origin || allowed.has(origin)) cb(null, true);
      else cb(null, false);
    },
  });

  await app.register(cookie, { secret: secrets.cookie });

  // Default ceiling for every route; sensitive routes tighten it via @RouteConfig({ rateLimit }).
  // Redis-backed so limits hold across instances; falls back to in-memory without Redis.
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    ...(redis ? { redis, nameSpace: 'sonara:rl:' } : {}),
    skipOnError: true, // a Redis outage must not take the API down
    allowList: (req) => env.RATE_LIMIT_DISABLED || req.url === '/health',
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Too many requests — try again in ${ctx.after}.`,
      code: AUTH_ERROR_CODES.rateLimited,
    }),
  });

  // Socket.IO (Jam sessions, live friend activity) on the same server; Redis relays across instances.
  app.useWebSocketAdapter(new SonaraIoAdapter(app, allowed, redis));

  app.useGlobalFilters(new HttpExceptionFilter());

  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  return app;
}
