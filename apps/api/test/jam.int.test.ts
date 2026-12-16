import { SOCKET_EVENTS, type FriendActivity, type JamState } from '@sonara/shared';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { applyControl, type StoredJam } from '../src/modules/realtime/jam.service.js';
import { SOCKET_BURST } from '../src/modules/realtime/realtime.gateway.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, ORIGIN, type TestApp, type TestClient } from './support/test-app.js';

type Ack<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

describe('applyControl', () => {
  const base: StoredJam = {
    code: 'ABCDEF',
    hostId: 'h',
    memberIds: ['h'],
    trackIds: ['a', 'b', 'c'],
    index: 0,
    isPlaying: true,
    positionMs: 1000,
    updatedAt: 10_000,
    version: 1,
  };

  it('advances, ignores duplicate "ended → next" reports, and restarts on early prev', () => {
    const next = applyControl(base, { action: 'next', fromIndex: 0 }, 11_000)!;
    expect(next).toMatchObject({ index: 1, positionMs: 0, version: 2 });
    expect(applyControl(next, { action: 'next', fromIndex: 0 }, 11_500)).toBeNull();
    expect(applyControl(next, { action: 'prev' }, 20_000)).toMatchObject({
      index: 1,
      positionMs: 0,
    });
    expect(applyControl(next, { action: 'prev' }, 12_000)).toMatchObject({ index: 0 });
    const paused = applyControl(base, { action: 'pause' }, 12_500)!;
    expect(paused).toMatchObject({ isPlaying: false, positionMs: 3500 });
    const last = applyControl({ ...base, index: 2 }, { action: 'next' }, 11_000)!;
    expect(last).toMatchObject({ index: 2, isPlaying: false });
    expect(applyControl(base, { action: 'jump', index: 9 })).toBeNull();
  });
});

describe('Jam sessions over Socket.IO (integration)', () => {
  let t: TestApp;
  let url: string;
  let host: TestClient;
  let guest: TestClient;
  let ids: string[];
  const sockets: Socket[] = [];

  const connect = (c: TestClient | null, origin = ORIGIN) =>
    new Promise<Socket>((resolve, reject) => {
      const s = io(url, {
        transports: ['websocket'],
        extraHeaders: { origin, ...(c ? { cookie: c.jar.header() } : {}) },
        reconnection: false,
      });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });

  const emit = <T>(s: Socket, event: string, body?: unknown) =>
    s.timeout(5000).emitWithAck(event, body) as Promise<Ack<T>>;

  const next = <T>(s: Socket, event: string) =>
    new Promise<T>((resolve) => s.once(event, (p: T) => resolve(p)));

  beforeAll(async () => {
    t = await createTestApp();
    ids = await t.app
      .get(CatalogImporter)
      .importTracks([
        fakeTrack('One', 'Jam Band'),
        fakeTrack('Two', 'Jam Band'),
        fakeTrack('Three', 'Jam Band'),
      ]);
    await t.app.listen(0, '127.0.0.1');
    url = await t.app.getUrl();
    url = url.replace('[::1]', '127.0.0.1');
    host = await t.signUp('Hosty');
    guest = await t.signUp('Guesty');
  }, 180_000);

  afterAll(async () => {
    for (const s of sockets) s.disconnect();
    await t?.close();
  });

  it('rejects unauthenticated sockets and foreign origins', async () => {
    await expect(connect(null)).rejects.toThrow(/Not signed in/);
    await expect(connect(host, 'https://evil.example')).rejects.toThrow();
  });

  it('host starts a Jam, a guest joins, and everyone shares one playback state', async () => {
    const created = await host.send<JamState>('POST', '/api/jams', {
      trackIds: [ids[0], ids[1], 'unknown'],
      index: 0,
      positionMs: 5000,
      isPlaying: false,
    });
    expect(created.status).toBe(201);
    const { code } = created.body;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(created.body.tracks.map((x) => x.title)).toEqual(['One', 'Two']);
    expect((await host.get<{ jam: JamState }>('/api/jams/mine')).body.jam?.code).toBe(code);

    const hs = await connect(host);
    const gs = await connect(guest);
    expect((await emit<JamState>(hs, SOCKET_EVENTS.jamJoin, { code })).ok).toBe(true);

    // Not a member yet → controls are refused.
    const early = await emit(gs, SOCKET_EVENTS.jamControl, { action: 'play' });
    expect(early).toMatchObject({ ok: false, code: 'NOT_IN_JAM' });

    const hostSeesJoin = next<JamState>(hs, SOCKET_EVENTS.jamState);
    const joined = await emit<JamState>(gs, SOCKET_EVENTS.jamJoin, { code: code.toLowerCase() });
    expect(joined.ok && joined.data.members.map((m) => [m.displayName, m.isHost])).toEqual([
      ['Hosty', true],
      ['Guesty', false],
    ]);
    expect((await hostSeesJoin).members).toHaveLength(2);

    // The guest presses play → the host receives the new state.
    const hostSeesPlay = next<JamState>(hs, SOCKET_EVENTS.jamState);
    await emit(gs, SOCKET_EVENTS.jamControl, { action: 'play' });
    expect(await hostSeesPlay).toMatchObject({ isPlaying: true, index: 0 });

    // Adding songs and skipping.
    const added = await emit<JamState>(gs, SOCKET_EVENTS.jamQueueUpdate, {
      op: 'add',
      trackIds: [ids[2]],
    });
    expect(added.ok && added.data.tracks.map((x) => x.title)).toEqual(['One', 'Two', 'Three']);
    const skip = await emit<JamState>(hs, SOCKET_EVENTS.jamControl, {
      action: 'next',
      fromIndex: 0,
    });
    expect(skip.ok && skip.data.index).toBe(1);
    const dup = await emit<JamState | null>(gs, SOCKET_EVENTS.jamControl, {
      action: 'next',
      fromIndex: 0,
    });
    expect(dup).toEqual({ ok: true, data: null });

    const bad = await emit(gs, SOCKET_EVENTS.jamControl, { action: 'seek' });
    expect(bad).toMatchObject({ ok: false, code: 'VALIDATION' });

    // A flood of events from one connection is throttled (bucket of SOCKET_BURST).
    const flood = await Promise.all(
      Array.from({ length: SOCKET_BURST + 5 }, () =>
        emit(gs, SOCKET_EVENTS.jamControl, { action: 'seek', positionMs: 1000 }),
      ),
    );
    expect(flood.some((a) => !a.ok && a.code === 'RATE_LIMITED')).toBe(true);

    // Only the host can end it; everyone is told.
    expect((await guest.send('DELETE', `/api/jams/${code}`)).status).toBe(403);
    const guestSeesEnd = next<{ code: string }>(gs, SOCKET_EVENTS.jamEnded);
    expect((await host.send('DELETE', `/api/jams/${code}`)).status).toBe(204);
    expect(await guestSeesEnd).toEqual({ code });
    expect((await guest.get(`/api/jams/${code}`)).status).toBe(404);
  });

  it('pushes a friend’s now-playing to followers in real time', async () => {
    await guest.send('PUT', `/api/me/following/${host.userId}`);
    const gs = await connect(guest);
    const live = next<FriendActivity>(gs, SOCKET_EVENTS.activityUpdate);
    await host.send('POST', '/api/me/player/now-playing', { trackId: ids[1], context: null });
    expect(await live).toMatchObject({
      live: true,
      user: { id: host.userId },
      track: { title: 'Two' },
    });
  });
});
