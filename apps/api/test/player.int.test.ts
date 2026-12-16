import type { QueueStateResponse, RecentlyPlayedItem } from '@sonara/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('player: queue state and listening history (integration)', () => {
  let t: TestApp;
  let me: TestClient;
  let ids: string[];

  beforeAll(async () => {
    t = await createTestApp();
    ids = await t.app
      .get(CatalogImporter)
      .importTracks([
        fakeTrack('One', 'Alpha', { genres: ['pop'] }),
        fakeTrack('Two', 'Alpha', { genres: ['pop'] }),
        fakeTrack('Three', 'Beta', { genres: ['rock'] }),
      ]);
    me = await t.signUp('Player Tester');
  }, 180_000);

  afterAll(async () => t?.close());

  it('returns an empty queue for a new user', async () => {
    const q = await me.get<QueueStateResponse>('/api/me/player/queue');
    expect(q.status).toBe(200);
    expect(q.body).toMatchObject({ trackIds: [], currentIndex: -1, positionMs: 0, repeat: 'OFF' });
  });

  it('saves and restores the queue, keeping duplicates and dropping unknown ids', async () => {
    const [a, b, c] = ids as [string, string, string];
    const save = await me.send('PUT', '/api/me/player/queue', {
      trackIds: [a, 'missing-track', b, a, c],
      currentIndex: 3,
      positionMs: 42_000,
      shuffle: true,
      repeat: 'ALL',
      context: { type: 'album', id: 'alb1' },
    });
    expect(save.status).toBe(204);
    const q = await me.get<QueueStateResponse>('/api/me/player/queue');
    expect(q.body.trackIds).toEqual([a, b, a, c]);
    expect(q.body.currentIndex).toBe(2); // still the second "One"
    expect(q.body.positionMs).toBe(42_000);
    expect(q.body.tracks.map((x) => x.title)).toEqual(['One', 'Two', 'One', 'Three']);
    expect(q.body).toMatchObject({
      shuffle: true,
      repeat: 'ALL',
      context: { type: 'album', id: 'alb1' },
    });
  });

  it('validates the queue payload', async () => {
    const bad = await me.send('PUT', '/api/me/player/queue', {
      trackIds: [],
      currentIndex: 0,
      positionMs: -1,
      shuffle: false,
      repeat: 'SOMETIMES',
      context: null,
    });
    expect(bad.status).toBe(400);
  });

  it('records listens (ignoring short skips) and lists recently played without duplicates', async () => {
    const [a, b] = ids as [string, string];
    const skip = await me.send<{ recorded: boolean }>('POST', '/api/me/player/history', {
      trackId: b,
      msPlayed: 1200,
      completed: false,
    });
    expect(skip.body.recorded).toBe(false);
    for (const tid of [a, b, a]) {
      const r = await me.send<{ recorded: boolean }>('POST', '/api/me/player/history', {
        trackId: tid,
        msPlayed: 30_000,
        completed: true,
        context: { type: 'search', id: null },
      });
      expect(r.status).toBe(202);
      expect(r.body.recorded).toBe(true);
    }
    const recent = await me.get<RecentlyPlayedItem[]>('/api/me/player/recent?limit=10');
    expect(recent.body.map((x) => x.track.title)).toEqual(['One', 'Two']);
    expect(recent.body[0]?.context).toEqual({ type: 'search', id: null });
  });

  it('keeps each user’s queue private', async () => {
    const other = await t.signUp('Someone Else');
    const q = await other.get<QueueStateResponse>('/api/me/player/queue');
    expect(q.body.trackIds).toEqual([]);
    expect((await t.app.inject({ method: 'GET', url: '/api/me/player/queue' })).statusCode).toBe(
      401,
    );
  });
});
