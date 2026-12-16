import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { createApp } from '../../src/bootstrap.js';
import { parseEnv } from '../../src/config/env.js';
import { PrismaService } from '../../src/infra/prisma/prisma.service.js';
import { seedGenres, seedPlans } from '../../src/modules/catalog/catalog.persist.js';
import { CookieJar } from './cookie-jar.js';
import { installFakeProviders, type Fakes } from './fake-providers.js';
import { startTestDb, type TestDb } from './test-db.js';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'Sonara-Test-2026';

export interface TestApp {
  app: NestFastifyApplication;
  db: TestDb;
  prisma: PrismaService;
  fakes: Fakes;
  redis: Redis;
  close(): Promise<void>;
  /** Registers a fresh user and returns a browser-like client signed in as them. */
  signUp(displayName?: string): Promise<TestClient>;
}

export interface TestClient {
  userId: string;
  jar: CookieJar;
  get<T = unknown>(
    url: string,
  ): Promise<{ status: number; body: T; headers: Record<string, unknown> }>;
  send<T = unknown>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ): Promise<{ status: number; body: T }>;
}

let users = 0;

/**
 * ioredis has the legacy `send_command` (the Socket.IO Redis adapter uses it for
 * PUBSUB NUMSUB); ioredis-mock doesn't. One API instance in tests → one subscriber.
 */
const proto = (RedisMock as unknown as { prototype: Record<string, unknown> }).prototype;
proto.send_command ??= function (
  _cmd: string,
  args: unknown[],
  cb?: (err: Error | null, res: unknown) => void,
): void {
  cb?.(null, args[0] === 'NUMSUB' ? [args[1], 1] : 1);
};

/** Full API against an embedded Postgres (genres + plans seeded), mock Redis and fake providers. */
export async function createTestApp(extraEnv: Record<string, string> = {}): Promise<TestApp> {
  const db = await startTestDb();
  const redis: Redis = new RedisMock();
  await redis.flushall();
  const app = await createApp(
    parseEnv({
      NODE_ENV: 'test',
      WEB_ORIGINS: ORIGIN,
      DATABASE_URL: db.url,
      DATABASE_POOL_MAX: '1',
      JWT_ACCESS_SECRET: 'a'.repeat(48),
      JWT_REFRESH_SECRET: 'r'.repeat(48),
      COOKIE_SECRET: 'c'.repeat(48),
      CSRF_SECRET: 's'.repeat(48),
      RATE_LIMIT_DISABLED: 'true',
      ...extraEnv,
    }),
    { redis },
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  const fakes = installFakeProviders(app);
  const prisma = app.get(PrismaService);
  await seedPlans(prisma);
  await seedGenres(prisma);

  const parse = (payload: string): unknown => {
    try {
      return JSON.parse(payload) as unknown;
    } catch {
      return payload;
    }
  };

  async function signUp(displayName = 'Test Listener'): Promise<TestClient> {
    const jar = new CookieJar();
    const csrfRes = await app.inject({ method: 'GET', url: '/api/auth/csrf' });
    jar.store(csrfRes);
    const csrf = csrfRes.json<{ csrfToken: string }>().csrfToken;
    const headers = () => ({ origin: ORIGIN, cookie: jar.header(), 'x-csrf-token': csrf });
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: headers(),
      payload: {
        email: `user${++users}-${Date.now()}@example.com`,
        password: PASSWORD,
        displayName,
      },
    });
    if (reg.statusCode !== 201) throw new Error(`sign-up failed: ${reg.body}`);
    jar.store(reg);
    return {
      userId: reg.json<{ id: string }>().id,
      jar,
      async get(url) {
        const r = await app.inject({ method: 'GET', url, headers: headers() });
        jar.store(r);
        return { status: r.statusCode, body: parse(r.body) as never, headers: r.headers };
      },
      async send(method, url, payload) {
        const r = await app.inject({ method, url, payload, headers: headers() });
        jar.store(r);
        return { status: r.statusCode, body: parse(r.body) as never };
      },
    };
  }

  return {
    app,
    db,
    prisma,
    fakes,
    redis,
    signUp,
    async close() {
      await app.close();
      await db.close();
    },
  };
}
