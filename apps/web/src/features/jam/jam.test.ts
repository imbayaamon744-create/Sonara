import { SOCKET_EVENTS, type JamState } from '@sonara/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { FakeEngine, streamRoute, track } from '@/test/fake-engine';
import {
  __resetPlayerInternals,
  configureEngine,
  selectCurrent,
  usePlayerStore,
} from '@/features/player/player-store';

type Handler = (payload: unknown) => void;
const fake = vi.hoisted(() => {
  const handlers = new Map<string, Set<(p: unknown) => void>>();
  const emitted: { event: string; body: unknown }[] = [];
  let reply: (event: string, body: unknown) => unknown = () => ({ ok: true, data: null });
  const socket = {
    on: (e: string, h: (p: unknown) => void) =>
      void (handlers.get(e) ?? handlers.set(e, new Set()).get(e)!).add(h),
    off: (e: string, h: (p: unknown) => void) => void handlers.get(e)?.delete(h),
    io: { on: () => undefined, off: () => undefined },
  };
  return {
    handlers,
    emitted,
    socket,
    setReply: (f: typeof reply) => (reply = f),
    reply: (e: string, b: unknown) => reply(e, b),
  };
});

vi.mock('@/lib/socket', () => ({
  acquireSocket: () => fake.socket,
  releaseSocket: () => undefined,
  emitAck: (_s: unknown, event: string, body?: unknown) => {
    fake.emitted.push({ event, body });
    return Promise.resolve(fake.reply(event, body));
  },
}));

const { startJam, endJam, joinJam, useJam } = await import('./jam-client');

const tracks = ['One', 'Two', 'Three'].map((t) => track(t));
const settle = () => new Promise((r) => setTimeout(r, 0));
let engine: FakeEngine;
let created: unknown;

const jamState = (over: Partial<JamState> = {}): JamState => ({
  code: 'ABC234',
  hostId: 'u1',
  members: [{ id: 'u1', username: 'ada', displayName: 'Ada', avatarUrl: null, isHost: true }],
  tracks,
  index: 1,
  isPlaying: true,
  positionMs: 5000,
  updatedAt: Date.now(),
  serverNow: Date.now(),
  version: 1,
  ...over,
});
const emit = (event: string, payload: unknown) =>
  fake.handlers.get(event)?.forEach((h: Handler) => h(payload));

beforeEach(() => {
  __resetPlayerInternals();
  usePlayerStore.getState().reset();
  useJam.setState({ status: 'idle', jam: null });
  engine = new FakeEngine();
  configureEngine(() => engine);
  fake.emitted.length = 0;
  fake.handlers.clear();
  created = undefined;
  fake.setReply((event) =>
    event === SOCKET_EVENTS.jamJoin ? { ok: true, data: jamState() } : { ok: true, data: null },
  );
  mockApi({
    signedIn: true,
    overrides: {
      ...streamRoute(),
      'POST /api/jams': (init) => {
        created = JSON.parse(init.body as string);
        return json(201, jamState());
      },
      'DELETE /api/jams/ABC234': () => json(204),
    },
  });
});

describe('Jam client', () => {
  it('starts a Jam from the current queue and follows the shared state', async () => {
    usePlayerStore.getState().playTracks(tracks, 1);
    await settle();
    engine.cb.onTime(5000, 180_000, 0);
    expect(await startJam()).toBe(true);
    expect(created).toMatchObject({
      trackIds: tracks.map((t) => t.id),
      index: 1,
      positionMs: 5000,
      isPlaying: true,
    });
    expect(useJam.getState()).toMatchObject({ status: 'active', jam: { code: 'ABC234' } });

    // Local controls now go to the session.
    usePlayerStore.getState().pause();
    usePlayerStore.getState().next();
    await settle();
    const controls = fake.emitted
      .filter((e) => e.event === SOCKET_EVENTS.jamControl)
      .map((e) => e.body);
    expect(controls).toEqual([{ action: 'pause', positionMs: 5000 }, { action: 'next' }]);

    // Someone skipped → everyone moves on; stale messages are ignored.
    emit(SOCKET_EVENTS.jamState, jamState({ index: 2, positionMs: 0, version: 3 }));
    await settle();
    expect(selectCurrent(usePlayerStore.getState())?.title).toBe('Three');
    emit(SOCKET_EVENTS.jamState, jamState({ index: 0, version: 2 }));
    expect(selectCurrent(usePlayerStore.getState())?.title).toBe('Three');

    // A finished song asks for "next" exactly from that index.
    engine.cb.onEnded();
    await settle();
    expect(fake.emitted.at(-1)).toEqual({
      event: SOCKET_EVENTS.jamControl,
      body: { action: 'next', fromIndex: 2 },
    });

    await endJam();
    expect(useJam.getState().status).toBe('idle');
    usePlayerStore.getState().next();
    expect(fake.emitted.at(-1)?.body).toEqual({ action: 'next', fromIndex: 2 });
  });

  it('joins with a code and leaves cleanly when the host ends it', async () => {
    expect(await joinJam('abc234')).toBe(true);
    expect(fake.emitted[0]).toEqual({ event: SOCKET_EVENTS.jamJoin, body: { code: 'ABC234' } });
    await settle();
    expect(selectCurrent(usePlayerStore.getState())?.title).toBe('Two');
    expect(engine.loaded.at(-1)?.opts.startAtMs).toBeGreaterThanOrEqual(5000);

    emit(SOCKET_EVENTS.jamEnded, { code: 'ABC234' });
    expect(useJam.getState()).toMatchObject({ status: 'idle', jam: null });
    expect(usePlayerStore.getState().status).toBe('paused');
  });

  it('reports a failed join', async () => {
    fake.setReply(() => ({ ok: false, code: 'JAM_NOT_FOUND', message: 'This Jam has ended.' }));
    expect(await joinJam('ZZZ999')).toBe(false);
    expect(useJam.getState().status).toBe('idle');
  });
});
