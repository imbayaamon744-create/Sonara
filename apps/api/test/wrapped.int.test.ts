import type { WrappedSummary } from '@sonara/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('wrapped (integration)', () => {
  let t: TestApp;
  let ana: TestClient;
  let ids: string[];

  beforeAll(async () => {
    t = await createTestApp();
    ids = await t.app
      .get(CatalogImporter)
      .importTracks([
        fakeTrack('Alpha', 'Neon Harbor'),
        fakeTrack('Bravo', 'Neon Harbor'),
        fakeTrack('Charlie', 'Quiet Fields'),
      ]);
    ana = await t.signUp('Ana Listener');
    const at = (iso: string, trackId: string, ms: number) => ({
      userId: ana.userId,
      trackId,
      playedAt: new Date(iso),
      msPlayed: ms,
      completed: ms >= 180_000,
    });
    const [a, b, c] = ids as [string, string, string];
    await t.prisma.listeningHistory.createMany({
      data: [
        at('2025-03-01T20:00:00Z', a, 200_000),
        at('2025-03-01T20:05:00Z', a, 200_000),
        at('2025-03-01T20:10:00Z', a, 200_000),
        at('2025-07-10T08:00:00Z', b, 180_000),
        at('2025-07-10T08:05:00Z', c, 10_000), // a skip: minutes count, plays don't
        // 23:30 UTC on New Year's Eve is already 2026 in Nairobi (UTC+3).
        at('2025-12-31T23:30:00Z', c, 240_000),
        at('2024-06-01T12:00:00Z', b, 60_000),
      ],
    });
  }, 180_000);

  afterAll(async () => t?.close());

  it('summarises a year in the listener’s time zone', async () => {
    const r = await ana.get<WrappedSummary>('/api/me/wrapped?year=2025&tz=UTC');
    expect(r.status).toBe(200);
    const w = r.body;
    expect(w.availableYears).toEqual([2025, 2024]);
    expect(w.totalPlays).toBe(5);
    expect(w.totalMinutes).toBe(Math.round(1_030_000 / 60_000));
    expect(w.uniqueTracks).toBe(3);
    expect(w.uniqueArtists).toBe(2);
    expect(w.topTracks.map((x) => [x.track.title, x.plays])).toEqual([
      ['Alpha', 3],
      ['Charlie', 1],
      ['Bravo', 1],
    ]);
    expect(w.topArtists[0]).toMatchObject({ artist: { name: 'Neon Harbor' }, plays: 4 });
    expect(w.peakHour).toBe(20);
    expect(w.busiestDay).toEqual({ date: '2025-03-01', minutes: 10 });
    expect(w.monthlyMinutes[2]).toBe(10);
    expect(w.monthlyMinutes[11]).toBe(4);

    const nairobi = await ana.get<WrappedSummary>('/api/me/wrapped?year=2025&tz=Africa/Nairobi');
    expect(nairobi.body.totalPlays).toBe(4);
    expect(nairobi.body.availableYears).toEqual([2026, 2025, 2024]);
    expect(nairobi.body.peakHour).toBe(23);
  });

  it('defaults to the latest year, handles empty years and rejects bad zones', async () => {
    const latest = await ana.get<WrappedSummary>('/api/me/wrapped?tz=UTC');
    expect(latest.body.year).toBe(2025);
    const empty = await ana.get<WrappedSummary>('/api/me/wrapped?year=2019');
    expect(empty.body).toMatchObject({
      totalMinutes: 0,
      topTracks: [],
      peakHour: null,
      busiestDay: null,
    });
    expect((await ana.get('/api/me/wrapped?tz=Mars/Olympus')).status).toBe(400);
    const ben = await t.signUp('Ben');
    expect((await ben.get<WrappedSummary>('/api/me/wrapped')).body.totalPlays).toBe(0);
  });
});
