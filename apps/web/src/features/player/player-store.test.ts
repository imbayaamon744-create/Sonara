import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { FakeEngine, streamRoute, track } from '@/test/fake-engine';
import { toast } from '@/lib/toast';
import {
  __resetPlayerInternals,
  configureEngine,
  flushListen,
  selectCurrent,
  usePlayerStore,
} from './player-store';

const tracks = ['One', 'Two', 'Three'].map((t) => track(t));
const state = () => usePlayerStore.getState();
const settle = () => new Promise((r) => setTimeout(r, 0));
const title = () => selectCurrent(state())?.title;

let engine: FakeEngine;
let api: ReturnType<typeof mockApi>;
let posted: unknown[];

beforeEach(() => {
  __resetPlayerInternals();
  state().reset();
  usePlayerStore.setState({ shuffle: false, repeat: 'OFF', crossfadeSec: 0, quality: 'auto' });
  engine = new FakeEngine();
  configureEngine(() => engine);
  posted = [];
  api = mockApi({
    signedIn: true,
    overrides: {
      ...streamRoute(),
      'POST /api/me/player/history': (init) => {
        posted.push(JSON.parse(init.body as string));
        return json(202, { recorded: true });
      },
    },
  });
});

afterEach(() => vi.restoreAllMocks());

describe('player store', () => {
  it('plays a list from the chosen track and preloads the next one', async () => {
    state().playTracks(tracks, 1, { type: 'album', id: 'al1' });
    await settle();
    expect(title()).toBe('Two');
    expect(engine.unlock).toHaveBeenCalled();
    expect(engine.loaded[0]?.opts.autoplay).toBe(true);
    expect(engine.lastUrl).toBe(`https://audio.test/${tracks[1]!.id}.mp3`);
    expect(engine.preloaded?.url).toBe(`https://audio.test/${tracks[2]!.id}.mp3`);
    expect(state()).toMatchObject({ status: 'playing', loaded: true, context: { type: 'album' } });
  });

  it('advances on end, stops after the last track, and loops with repeat all', async () => {
    state().playTracks(tracks, 2);
    await settle();
    engine.cb.onEnded();
    expect(state().status).toBe('paused');
    expect(title()).toBe('Three');

    state().cycleRepeat(); // ALL
    engine.cb.onEnded();
    await settle();
    expect(title()).toBe('One');
  });

  it('repeat one loops the current track and skips preloading', async () => {
    state().playTracks(tracks, 0);
    await settle();
    state().cycleRepeat();
    state().cycleRepeat(); // ONE
    await settle();
    expect(engine.loop).toBe(true);
    expect(engine.preloaded).toBeNull();
  });

  it('takes over the preloaded track on gapless / crossfade hand-off', async () => {
    state().playTracks(tracks, 0);
    await settle();
    const loadsBefore = engine.loaded.length;
    engine.cb.onAdvance();
    await settle();
    expect(title()).toBe('Two');
    expect(engine.loaded.length).toBe(loadsBefore); // no reload — the engine already switched
    expect(engine.preloaded?.url).toContain(tracks[2]!.id);
  });

  it('previous restarts the track after 3 s, otherwise goes back', async () => {
    state().playTracks(tracks, 1);
    await settle();
    engine.cb.onTime(10_000, 180_000, 20_000);
    state().previous();
    expect(engine.position).toBe(0);
    expect(title()).toBe('Two');
    engine.cb.onTime(1000, 180_000, 20_000);
    state().previous();
    await settle();
    expect(title()).toBe('One');
  });

  it('records listens longer than 5 s when the track changes', async () => {
    state().playTracks(tracks, 0, { type: 'search', id: null });
    await settle();
    for (let t = 0; t <= 40_000; t += 1000) engine.cb.onTime(t, 180_000, 60_000);
    state().next();
    await settle();
    expect(posted).toEqual([
      {
        trackId: tracks[0]!.id,
        msPlayed: 40_000,
        completed: false,
        context: { type: 'search', id: null },
      },
    ]);
    // A 2 s skip isn't recorded.
    engine.cb.onTime(2000, 180_000, 60_000);
    flushListen(false);
    await settle();
    expect(posted).toHaveLength(1);
  });

  it('a seek is not counted as listening time', async () => {
    state().playTracks(tracks, 0);
    await settle();
    engine.cb.onTime(1000, 180_000, 0);
    engine.cb.onTime(150_000, 180_000, 0); // jumped
    engine.cb.onTime(151_000, 180_000, 0);
    engine.cb.onEnded();
    await settle();
    // 1 s before the jump + 1 s after it; the 149 s jump itself is ignored.
    expect((posted[0] as { msPlayed: number }).msPlayed).toBe(2000);
  });

  it('re-fetches the stream URL once after a media error and resumes at the same spot', async () => {
    state().playTracks(tracks, 0);
    await settle();
    engine.cb.onTime(42_000, 180_000, 60_000);
    engine.cb.onError({ code: 'media', message: 'expired' });
    await settle();
    const streamCalls = api.calls.filter((c) => c.endsWith('/stream'));
    expect(streamCalls.filter((c) => c.includes(tracks[0]!.id))).toHaveLength(2);
    expect(engine.loaded.at(-1)?.opts.startAtMs).toBe(42_000);
  });

  it('skips a track that can’t be played and tells the user', async () => {
    const error = vi.spyOn(toast, 'error').mockImplementation(() => 0);
    mockApi({
      signedIn: true,
      overrides: {
        ...streamRoute(),
        [`GET /api/tracks/${tracks[0]!.id}/stream`]: () =>
          json(422, { message: 'Not playable', code: 'NOT_PLAYABLE' }),
      },
    });
    state().playTracks(tracks, 0);
    await settle();
    await settle();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('One'));
    expect(title()).toBe('Two');
  });

  it('restores a saved queue paused and only loads audio when the user presses play', async () => {
    state().hydrate({
      trackIds: tracks.map((t) => t.id),
      currentIndex: 1,
      positionMs: 65_000,
      shuffle: true,
      repeat: 'ALL',
      context: { type: 'playlist', id: 'p1' },
      tracks,
      updatedAt: new Date().toISOString(),
    });
    expect(state()).toMatchObject({
      status: 'paused',
      loaded: false,
      positionMs: 65_000,
      shuffle: true,
    });
    expect(title()).toBe('Two');
    expect(engine.loaded).toHaveLength(0);
    state().play();
    await settle();
    expect(engine.loaded[0]?.opts).toMatchObject({ autoplay: true, startAtMs: 65_000 });
  });

  it('does not let a restored queue replace something already playing', async () => {
    state().playTracks(tracks, 0);
    await settle();
    state().hydrate({
      trackIds: [tracks[2]!.id],
      currentIndex: 0,
      positionMs: 0,
      shuffle: false,
      repeat: 'OFF',
      context: null,
      tracks: [tracks[2]!],
      updatedAt: null,
    });
    expect(title()).toBe('One');
  });

  it('sleep timer "end of track" pauses instead of advancing', async () => {
    state().playTracks(tracks, 0);
    await settle();
    state().setSleep({ mode: 'track' });
    await settle();
    expect(engine.preloaded).toBeNull();
    engine.cb.onEnded();
    expect(state()).toMatchObject({ status: 'paused', sleep: null });
    expect(title()).toBe('One');
  });

  it('queue edits refresh the preloaded track', async () => {
    state().playTracks(tracks, 0);
    await settle();
    const extra = track('Inserted');
    state().playNext([extra]);
    await settle();
    expect(engine.preloaded?.url).toContain(extra.id);
  });

  it('removing the playing track starts the next one', async () => {
    state().playTracks(tracks, 0);
    await settle();
    state().remove(state().items[0]!.uid);
    await settle();
    expect(title()).toBe('Two');
    expect(engine.lastUrl).toContain(tracks[1]!.id);
  });

  it('passes volume, speed, crossfade and EQ settings to the engine', () => {
    state().setVolume(0.3);
    state().toggleMute();
    state().setRate(1.5);
    state().setCrossfade(6);
    state().setEqPreset('bassBoost');
    expect(engine.volume).toEqual({ volume: 0.3, muted: true });
    expect(engine.rate).toBe(1.5);
    expect(engine.crossfade).toBe(6000);
    expect(engine.eq?.[0]).toBeGreaterThan(0);
    state().setEqPreset('flat');
    expect(engine.eq).toBeNull();
  });

  it('shows the preview clip length for preview streams', async () => {
    mockApi({ signedIn: true, overrides: streamRoute('PREVIEW') });
    state().playTracks(tracks, 0);
    await settle();
    expect(state().stream?.kind).toBe('PREVIEW');
    expect(state().durationMs).toBe(30_000);
  });
});
