import type { AdminPage, AdminReport, AdminStats, AdminTrack, AdminUser } from '@sonara/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('admin dashboard & reports (integration)', () => {
  let t: TestApp;
  let admin: TestClient;
  let ana: TestClient;
  let ids: string[];

  beforeAll(async () => {
    t = await createTestApp();
    ids = await t.app
      .get(CatalogImporter)
      .importTracks([
        fakeTrack('Takedown Tune', 'Neon Harbor'),
        fakeTrack('Keeper', 'Neon Harbor'),
      ]);
    admin = await t.signUp('Ada Admin');
    ana = await t.signUp('Ana Listener');
    await t.prisma.user.update({ where: { id: admin.userId }, data: { role: 'ADMIN' } });
    // Role is carried in the access token; a refresh picks the promotion up.
    expect((await admin.send('POST', '/api/auth/refresh')).status).toBeLessThan(300);
  }, 180_000);

  afterAll(async () => t?.close());

  it('refuses non-admins and signed-out visitors', async () => {
    expect((await ana.get('/api/admin/stats')).status).toBe(403);
    expect(
      (await ana.send('PATCH', `/api/admin/users/${ana.userId}`, { role: 'ADMIN' })).status,
    ).toBe(403);
    const anon = await t.app.inject({ method: 'GET', url: '/api/admin/stats' });
    expect(anon.statusCode).toBe(401);
  });

  it('shows overview stats and searchable users', async () => {
    const s = await admin.get<AdminStats>('/api/admin/stats');
    expect(s.status).toBe(200);
    expect(s.body.users.total).toBeGreaterThanOrEqual(2);
    expect(s.body.users.admins).toBe(1);
    expect(s.body.catalog.tracks).toBeGreaterThanOrEqual(2);

    const u = await admin.get<AdminPage<AdminUser>>('/api/admin/users?q=ana');
    expect(u.status).toBe(200);
    expect(u.body.items.map((x) => x.id)).toEqual([ana.userId]);
  });

  it('changes plans, refuses self-demotion, and disabling ends sessions', async () => {
    const dl = `/api/tracks/${ids[1]}/download`;
    expect((await ana.get<{ code: string }>(dl)).body.code).toBe('PREMIUM_REQUIRED');

    const up = await admin.send<AdminUser>('PATCH', `/api/admin/users/${ana.userId}`, {
      plan: 'PREMIUM',
    });
    expect(up.status).toBe(200);
    expect(up.body.plan).toBe('PREMIUM');
    // Still signed in after a plan change, and the new plan arrives with the refreshed token.
    expect((await ana.send('POST', '/api/auth/refresh')).status).toBeLessThan(300);
    const ok = await ana.get<{ protocol: string; kind: string }>(dl);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ protocol: 'progressive', kind: 'FULL' });

    expect(
      (await admin.send('PATCH', `/api/admin/users/${admin.userId}`, { role: 'USER' })).status,
    ).toBe(400);
    expect(
      (await admin.send('PATCH', `/api/admin/users/${admin.userId}`, { disabled: true })).status,
    ).toBe(400);
    expect((await admin.send('PATCH', `/api/admin/users/${ana.userId}`, {})).status).toBe(400);

    const off = await admin.send<AdminUser>('PATCH', `/api/admin/users/${ana.userId}`, {
      disabled: true,
    });
    expect(off.body.disabled).toBe(true);
    expect((await ana.send('POST', '/api/auth/refresh')).status).toBe(401);

    await admin.send('PATCH', `/api/admin/users/${ana.userId}`, { disabled: false });
  });

  it('takes a track down everywhere and restores it', async () => {
    const id = ids[0]!;
    // Warm the stream cache first so the takedown has to clear it.
    expect((await admin.get(`/api/tracks/${id}/stream`)).status).toBe(200);

    expect((await admin.send('PATCH', `/api/admin/tracks/${id}`, { hidden: true })).status).toBe(
      204,
    );
    const s = await admin.get<{ code?: string }>(`/api/tracks/${id}/stream`);
    expect(s.status).toBe(404);
    expect(s.body.code).toBe('NOT_PLAYABLE');
    const list = await admin.get<AdminPage<AdminTrack>>('/api/admin/tracks?q=Takedown');
    expect(list.body.items[0]).toMatchObject({ id, hidden: true });

    await admin.send('PATCH', `/api/admin/tracks/${id}`, { hidden: false });
    expect((await admin.get(`/api/tracks/${id}/stream`)).status).toBe(200);
    expect((await admin.send('PATCH', '/api/admin/tracks/nope', { hidden: true })).status).toBe(
      404,
    );
  });

  it('accepts reports once per person and lets admins resolve them', async () => {
    const ben = await t.signUp('Ben Reporter');
    const report = { targetType: 'TRACK', targetId: ids[1], reason: 'Wrong metadata' };
    expect((await ben.send('POST', '/api/reports', report)).status).toBe(202);
    expect((await ben.send('POST', '/api/reports', report)).status).toBe(202);
    expect((await ben.send('POST', '/api/reports', { ...report, reason: 'Nope' })).status).toBe(
      400,
    );

    const open = await admin.get<AdminPage<AdminReport>>('/api/admin/reports?status=OPEN');
    expect(open.body.total).toBe(1);
    const r = open.body.items[0]!;
    expect(r).toMatchObject({ targetLabel: 'Keeper', reason: 'Wrong metadata' });
    expect(r.reporter?.displayName).toBe('Ben Reporter');

    expect(
      (await admin.send('PATCH', `/api/admin/reports/${r.id}`, { status: 'RESOLVED' })).status,
    ).toBe(204);
    const after = await admin.get<AdminPage<AdminReport>>('/api/admin/reports?status=OPEN');
    expect(after.body.total).toBe(0);
    expect((await admin.get<AdminStats>('/api/admin/stats')).body.reports.open).toBe(0);
  });
});
