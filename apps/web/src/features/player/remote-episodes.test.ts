import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { FakeEngine, streamRoute, track } from '@/test/fake-engine';
import { episodeToTrack } from '@/lib/episode-track';
import {
  __resetPlayerInternals,
  applyRemoteState,
  configureEngine,
  flushListen,
  selectCurrent,
  setRemoteControl,
  usePlayerStore,
  type RemoteControl,
} from './player-store';

const state = () => usePlayerStore.getState();
const settle = () => new Promise((r) => setTimeout(r, 0));
const tracks = ['One', 'Two', 'Three'].map((t) => track(t));
let engine: FakeEngine;
let api: ReturnType<typeof mockApi>;

beforeEach(() => {
  __resetPlayerInternals();
  state().reset();
  usePlayerStore.setState({ shuffle: false, repeat: 'OFF', crossfadeSec: 0, quality: 'auto' });
  engine = new FakeEngine();
  configureEngine(() => engine);
  api = mockApi({
    signedIn: true,
    overrides: {
      ...streamRoute(),
      'GET /api/episodes/*/stream': (init) => {
        const id = new URL(init.url).pathname.split('/')[3]!;
        return json(200, {
          trackId: `ep:${id}`,
          url: `https://pod.test/${id}.mp3`,
          kind: 'FULL',
          protocol: 'progressive',
          mimeType: null,
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          durationMs: null,
        });
      },
      'POST /api/me/player/history': () => json(202, { recorded: true }),
    },
  });
});

afterEach(() => vi.restoreAllMocks());

describe('podcast episodes in the player', () => {
  const ep = episodeToTrack(
    { id: 'e1', title: 'Pilot', durationMs: 1_800_000, explicit: false, imageUrl: null },
    { id: 'p1', title: 'Night Signals', publisher: 'Harbor Radio', imageUrl: 'https://img/x.jpg' },
  );

  it('streams from the episode endpoint, resumes at the saved spot and skips music history', async () => {
    state().playTracks([ep], 0, { type: 'episode', id: 'e1' }, 600_000);
    await settle();
    expect(engine.lastUrl).toBe('https://pod.test/e1.mp3');
    expect(engine.loaded[0]?.opts.startAtMs).toBe(600_000);
    expect(selectCurrent(state())).toMatchObject({
      title: 'Pilot',
      album: { imageUrl: 'https://img/x.jpg' },
    });
    engine.cb.onTime(700_000, 1_800_000, 0);
    flushListen(true);
    expect(api.calls).not.toContain('POST /api/me/player/history');
  });
});

describe('remote control (Jam)', () => {
  const remote = (): RemoteControl & Record<string, ReturnType<typeof vi.fn>> => ({
    play: vi.fn(),
    pause: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    jumpTo: vi.fn(),
    seek: vi.fn(),
    playTracks: vi.fn(),
    addToQueue: vi.fn(),
    ended: vi.fn(),
  });

  it('routes transport and queue actions to the session instead of the local queue', async () => {
    applyRemoteState({ tracks, index: 0, isPlaying: false, positionMs: 0 });
    await settle();
    const r = remote();
    setRemoteControl(r);
    state().play();
    state().seek(42_000);
    state().next();
    state().previous();
    state().addToQueue([tracks[2]!]);
    state().playTracks(tracks, 1);
    state().toggleShuffle();
    expect(r.play).toHaveBeenCalled();
    expect(r.seek).toHaveBeenCalledWith(42_000);
    expect(r.next).toHaveBeenCalled();
    expect(r.previous).toHaveBeenCalled();
    expect(r.addToQueue).toHaveBeenCalledWith([tracks[2]]);
    expect(r.playTracks).toHaveBeenCalledWith(tracks, 1);
    expect(state().shuffle).toBe(false);
    // Local engine didn't start anything by itself.
    expect(engine.loaded).toHaveLength(1);
    expect(engine.loaded[0]?.opts.autoplay).toBe(false);
  });

  it('reports the end of a song instead of advancing locally', async () => {
    const r = remote();
    setRemoteControl(r);
    applyRemoteState({ tracks, index: 1, isPlaying: true, positionMs: 0 });
    await settle();
    engine.cb.onEnded();
    expect(r.ended).toHaveBeenCalledWith(1);
    expect(selectCurrent(state())?.title).toBe('Two');
    expect(engine.preloaded).toBeNull();
  });

  it('follows the session: loads the song at its position, then corrects drift and play state', async () => {
    applyRemoteState({ tracks, index: 2, isPlaying: true, positionMs: 30_000 });
    await settle();
    expect(selectCurrent(state())?.title).toBe('Three');
    expect(engine.loaded.at(-1)?.opts).toMatchObject({ autoplay: true, startAtMs: 30_000 });

    engine.cb.onTime(31_000, 180_000, 0);
    // Small drift → no seek; large drift → seek.
    applyRemoteState({ tracks, index: 2, isPlaying: true, positionMs: 31_800 });
    expect(engine.position).toBe(30_000);
    applyRemoteState({ tracks, index: 2, isPlaying: true, positionMs: 90_000 });
    expect(engine.position).toBe(90_000);
    // Paused remotely → paused here, without reloading.
    applyRemoteState({
      tracks: [...tracks, track('Four')],
      index: 2,
      isPlaying: false,
      positionMs: 90_000,
    });
    expect(state().status).toBe('paused');
    expect(engine.loaded).toHaveLength(1);
    expect(state().items).toHaveLength(4);
  });
});
