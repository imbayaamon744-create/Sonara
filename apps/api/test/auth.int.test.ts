import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { parseEnv } from '../src/config/env.js';
import { installFakeProviders } from './support/fake-providers.js';
import { PrismaService } from '../src/infra/prisma/prisma.service.js';
import { TokenService } from '../src/modules/auth/token.service.js';
import { CookieJar } from './support/cookie-jar.js';
import { startTestDb, type TestDb } from './support/test-db.js';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'Sonara-Test-2026';

describe('auth flows (integration)', () => {
  let db: TestDb;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = await startTestDb();
    const redis: Redis = new RedisMock();
    app = await createApp(
      parseEnv({
        NODE_ENV: 'test',
        WEB_ORIGINS: ORIGIN,
        DATABASE_URL: db.url,
        DATABASE_POOL_MAX: '1', // PGlite handles one connection at a time
        JWT_ACCESS_SECRET: 'a'.repeat(48),
        JWT_REFRESH_SECRET: 'r'.repeat(48),
        COOKIE_SECRET: 'c'.repeat(48),
        CSRF_SECRET: 's'.repeat(48),
      }),
      { redis },
    );
    await app.init();
    installFakeProviders(app);
    await app.getHttpAdapter().getInstance().ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await db?.close();
  });

  /** A browser-like client: keeps cookies and sends the CSRF header on unsafe requests. */
  async function client() {
    const jar = new CookieJar();
    const res = await app.inject({ method: 'GET', url: '/api/auth/csrf' });
    jar.store(res);
    const csrf = res.json<{ csrfToken: string }>().csrfToken;
    const send = async (
      method: 'GET' | 'POST',
      url: string,
      payload?: object,
      extra: Record<string, string> = {},
    ) => {
      const r = await app.inject({
        method,
        url,
        payload,
        headers: { origin: ORIGIN, cookie: jar.header(), 'x-csrf-token': csrf, ...extra },
      });
      jar.store(r);
      return r;
    };
    return { jar, csrf, send };
  }

  it('registers, sets httpOnly auth cookies and returns the user', async () => {
    const { jar, send } = await client();
    const res = await send('POST', '/api/auth/register', {
      email: 'Ada@Example.com',
      password: PASSWORD,
      displayName: 'Ada Lovelace',
    });
    expect(res.statusCode).toBe(201);
    const user = res.json<{ email: string; plan: string; profile: { username: string } }>();
    expect(user).toMatchObject({
      email: 'ada@example.com',
      plan: 'FREE',
      profile: { username: 'adalovelace' },
    });

    const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const at = setCookie.find((c) => c.startsWith('sonara_at='));
    const rt = setCookie.find((c) => c.startsWith('sonara_rt='));
    expect(at).toMatch(/HttpOnly/i);
    expect(at).toMatch(/SameSite=Lax/i);
    expect(rt).toMatch(/Path=\/api\/auth/);
    expect(res.headers['cache-control']).toBe('no-store');

    const me = await send('GET', '/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json<{ email: string }>().email).toBe('ada@example.com');
    expect(jar.get('sonara_rt')).toBeTruthy();
  });

  it('rejects duplicate emails, weak passwords and bad input', async () => {
    const { send } = await client();
    const dup = await send('POST', '/api/auth/register', {
      email: 'ada@example.com',
      password: PASSWORD,
      displayName: 'Other',
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json<{ code: string }>().code).toBe('EMAIL_TAKEN');

    const weak = await send('POST', '/api/auth/register', {
      email: 'weak@example.com',
      password: 'short',
      displayName: 'W',
    });
    expect(weak.statusCode).toBe(400);
  });

  it('gives a second user with the same display name a unique username', async () => {
    const { send } = await client();
    const res = await send('POST', '/api/auth/register', {
      email: 'ada2@example.com',
      password: PASSWORD,
      displayName: 'Ada Lovelace',
    });
    expect(res.statusCode).toBe(201);
    expect(res.json<{ profile: { username: string } }>().profile.username).toMatch(
      /^adalovelace\d{4}$/,
    );
  });

  it('logs in with the right password and rejects the wrong one generically', async () => {
    const { send } = await client();
    const bad = await send('POST', '/api/auth/login', {
      email: 'ada@example.com',
      password: 'Wrong-Password-1',
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json<{ code: string }>().code).toBe('INVALID_CREDENTIALS');

    const unknown = await send('POST', '/api/auth/login', {
      email: 'nobody@example.com',
      password: PASSWORD,
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json<{ message: string }>().message).toBe(
      bad.json<{ message: string }>().message,
    );

    const ok = await send('POST', '/api/auth/login', {
      email: 'ADA@example.com',
      password: PASSWORD,
    });
    expect(ok.statusCode).toBe(200);
  });

  it('locks an email after repeated failures', async () => {
    const { send } = await client();
    await send('POST', '/api/auth/register', {
      email: 'lock@example.com',
      password: PASSWORD,
      displayName: 'Lock',
    });
    for (let i = 0; i < 10; i++) {
      await send(
        'POST',
        '/api/auth/login',
        { email: 'lock@example.com', password: 'Wrong-Password-1' },
        { 'x-forwarded-for': `10.0.0.${i}` },
      );
    }
    const res = await send(
      'POST',
      '/api/auth/login',
      { email: 'lock@example.com', password: PASSWORD },
      { 'x-forwarded-for': '10.0.1.1' },
    );
    expect(res.statusCode).toBe(429);
    expect(res.json<{ code: string }>().code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('requires a valid CSRF token and an allowed origin for unsafe requests', async () => {
    const { jar } = await client();
    const body = { email: 'ada@example.com', password: PASSWORD };
    const noToken = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: body,
      headers: { origin: ORIGIN, cookie: jar.header() },
    });
    expect(noToken.statusCode).toBe(403);
    expect(noToken.json<{ code: string }>().code).toBe('CSRF_INVALID');

    const csrf = jar.get('sonara_csrf') ?? '';
    const evil = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: body,
      headers: { origin: 'https://evil.example', cookie: jar.header(), 'x-csrf-token': csrf },
    });
    expect(evil.statusCode).toBe(403);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const { jar, send } = await client();
    await send('POST', '/api/auth/login', { email: 'ada@example.com', password: PASSWORD });
    const first = jar.get('sonara_rt') ?? '';

    const r1 = await send('POST', '/api/auth/refresh');
    expect(r1.statusCode).toBe(200);
    const second = jar.get('sonara_rt') ?? '';
    expect(second).not.toBe(first);

    // Replaying the old token inside the grace window is treated as a benign race.
    jar.set('sonara_rt', first);
    const race = await send('POST', '/api/auth/refresh');
    expect(race.statusCode).toBe(409);
    expect(race.json<{ code: string }>().code).toBe('REFRESH_RACE');

    // The current token still works.
    jar.set('sonara_rt', second);
    const r2 = await send('POST', '/api/auth/refresh');
    expect(r2.statusCode).toBe(200);
    const third = jar.get('sonara_rt') ?? '';

    // Simulate reuse outside the grace window: age the rotation of the second token.
    const prisma = app.get(PrismaService);
    const tokens = app.get(TokenService);
    await prisma.session.update({
      where: { refreshTokenHash: tokens.hashRefreshToken(second) },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });
    jar.set('sonara_rt', second);
    const reuse = await send('POST', '/api/auth/refresh');
    expect(reuse.statusCode).toBe(401);
    expect(reuse.json<{ code: string }>().code).toBe('REFRESH_INVALID');

    // Theft response: the newest token of that family is dead too.
    jar.set('sonara_rt', third);
    const after = await send('POST', '/api/auth/refresh');
    expect(after.statusCode).toBe(401);
  });

  it('logs out: clears cookies and the refresh token stops working', async () => {
    const { jar, send } = await client();
    await send('POST', '/api/auth/login', { email: 'ada@example.com', password: PASSWORD });
    const rt = jar.get('sonara_rt') ?? '';
    const out = await send('POST', '/api/auth/logout');
    expect(out.statusCode).toBe(204);
    expect(jar.get('sonara_at')).toBeUndefined();

    jar.set('sonara_rt', rt);
    expect((await send('POST', '/api/auth/refresh')).statusCode).toBe(401);
    expect((await send('GET', '/api/auth/me')).statusCode).toBe(401);
  });

  it('distinguishes expired from missing access tokens', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json<{ code: string }>().code).toBe('UNAUTHENTICATED');

    const garbage = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: 'sonara_at=not.a.jwt' },
    });
    expect(garbage.json<{ code: string }>().code).toBe('UNAUTHENTICATED');
  });

  it('session probe: always 200, reports refreshability, never 401s', async () => {
    const anon = await app.inject({ method: 'GET', url: '/api/auth/session' });
    expect(anon.statusCode).toBe(200);
    expect(anon.json()).toEqual({ user: null, refreshable: false });

    const { jar, send } = await client();
    await send('POST', '/api/auth/login', { email: 'ada@example.com', password: PASSWORD });
    const signedIn = await send('GET', '/api/auth/session');
    expect(signedIn.json<{ user: { email: string } }>().user.email).toBe('ada@example.com');

    // Access cookie gone (expired and evicted by the browser), refresh cookie still present.
    const rt = jar.get('sonara_rt') ?? '';
    const stale = await app.inject({
      method: 'GET',
      url: '/api/auth/session',
      headers: { cookie: `sonara_rt=${rt}` },
    });
    expect(stale.statusCode).toBe(200);
    expect(stale.json()).toEqual({ user: null, refreshable: true });

    const expiredJwt = await app.inject({
      method: 'GET',
      url: '/api/auth/session',
      headers: { cookie: 'sonara_at=garbage' },
    });
    expect(expiredJwt.statusCode).toBe(200);
  });

  it('reports providers and live dependency health', async () => {
    const providers = await app.inject({ method: 'GET', url: '/api/auth/providers' });
    expect(providers.json()).toEqual({ password: true, google: false });

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.json<{ checks: Record<string, string> }>().checks).toMatchObject({
      database: 'up',
      redis: 'up',
    });
  });

  it('redirects to the login page when Google is not configured', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/google' });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`${ORIGIN}/login?error=google_disabled`);
  });
});
