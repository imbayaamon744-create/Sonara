import type { PlayContext, QueueStateResponse, StreamResponse, TrackSummary } from '@sonara/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';
import { catalogApi } from '@/features/catalog/api';
import { podcastApi } from '@/features/podcasts/api';
import { episodeIdOf, isEpisodeId } from '@/lib/episode-track';
import type { EngineSource, PlaybackEngine } from './engine-types';
import { offlineStream } from '@/features/offline/offline-store';
import { eqGains, EQ_PRESETS, type EqPresetId } from './eq-presets';
import * as Q from './queue-model';
import { playerApi } from './player-api';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';
export type QualityPref = 'auto' | 'low' | 'normal' | 'high' | 'very_high';
export type SleepTimer = { mode: 'time'; endsAt: number } | { mode: 'track' } | null;

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const MAX_CROSSFADE_S = 12;

interface PlayerData extends Q.QueueState {
  status: PlayerStatus;
  positionMs: number;
  durationMs: number;
  bufferedMs: number;
  /** Stream info for the loaded track (PREVIEW → show the badge, clip length). */
  stream: { trackId: string; kind: 'FULL' | 'PREVIEW' } | null;
  /** The engine has the current track loaded (false after restoring a saved queue). */
  loaded: boolean;
  context: PlayContext | null;
  eqBypassed: boolean;
  sleep: SleepTimer;
  // Preferences (persisted locally)
  volume: number;
  muted: boolean;
  rate: number;
  crossfadeSec: number;
  eqPreset: EqPresetId;
  quality: QualityPref;
}

export interface PlayerActions {
  playTracks: (
    tracks: readonly TrackSummary[],
    startIndex?: number,
    context?: PlayContext | null,
    /** Resume point for the first track (podcast episodes). */
    startAtMs?: number,
  ) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  jumpTo: (index: number) => void;
  seek: (ms: number) => void;
  seekBy: (deltaMs: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  setRate: (r: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setCrossfade: (sec: number) => void;
  setEqPreset: (id: EqPresetId) => void;
  setQuality: (q: QualityPref) => void;
  playNext: (tracks: readonly TrackSummary[]) => void;
  addToQueue: (tracks: readonly TrackSummary[]) => void;
  remove: (uid: string) => void;
  move: (from: number, to: number) => void;
  clearUpcoming: () => void;
  setSleep: (timer: SleepTimer) => void;
  hydrate: (saved: QueueStateResponse) => void;
  reset: () => void;
}

export type PlayerState = PlayerData & PlayerActions;

const INITIAL: Omit<
  PlayerData,
  'volume' | 'muted' | 'rate' | 'crossfadeSec' | 'eqPreset' | 'quality'
> = {
  ...Q.EMPTY_QUEUE,
  status: 'idle',
  positionMs: 0,
  durationMs: 0,
  bufferedMs: 0,
  stream: null,
  loaded: false,
  context: null,
  eqBypassed: false,
  sleep: null,
};

// ── Remote control (Jam sessions) ────────────────────────────────────────────────

/**
 * While a Jam is active, transport and queue actions go to the shared session instead of the
 * local queue; the session's state then comes back through `applyRemoteState`.
 */
export interface RemoteControl {
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  jumpTo: (index: number) => void;
  seek: (ms: number) => void;
  /** "Play these" inside a Jam = add them and jump to the first one. */
  playTracks: (tracks: readonly TrackSummary[], startIndex: number) => void;
  addToQueue: (tracks: readonly TrackSummary[]) => void;
  /** The current song finished on this device. */
  ended: (index: number) => void;
}

let remote: RemoteControl | null = null;

export function setRemoteControl(r: RemoteControl | null): void {
  remote = r;
  if (r) {
    preloadedUid = null;
    engine?.preload(null);
  }
}

export const isRemoteControlled = (): boolean => remote != null;

/** Consulted before a manual "next" (plan skip limits). Returning false cancels the skip. */
let skipGuard: ((current: TrackSummary | null) => boolean) | null = null;
export function setSkipGuard(guard: ((current: TrackSummary | null) => boolean) | null): void {
  skipGuard = guard;
}

function remoteOnly(): void {
  toast('Not available during a Jam.');
}

/** Drift beyond this is corrected with a seek. */
const REMOTE_DRIFT_MS = 1500;

/**
 * Makes the local player follow a remote (Jam) state: loads the right song at the right
 * position and matches play/pause. `positionMs` is already corrected for elapsed time.
 */
export function applyRemoteState(r: {
  tracks: readonly TrackSummary[];
  index: number;
  isPlaying: boolean;
  positionMs: number;
}): void {
  const s = get();
  const target = r.tracks[r.index];
  if (!target) {
    if (s.loaded) getEngine().pause();
    set({ ...Q.EMPTY_QUEUE, status: s.index === -1 ? 'idle' : 'paused', loaded: false });
    return;
  }
  const sameList =
    s.items.length === r.tracks.length && s.items.every((it, i) => it.track.id === r.tracks[i]!.id);
  const items = sameList ? s.items : Q.toItems(r.tracks);
  const current = s.items[s.index];
  const sameTrack = s.loaded && current?.track.id === target.id;
  // Keep the playing item's identity so nothing reloads when only the list around it changed.
  if (sameTrack && !sameList) items[r.index] = current;
  set({
    items,
    original: items,
    index: r.index,
    shuffle: false,
    repeat: 'OFF',
    context: { type: 'queue', id: null },
  });
  if (!sameTrack) {
    void loadIndex(r.index, r.isPlaying, r.positionMs);
    return;
  }
  const eng = getEngine();
  if (Math.abs(get().positionMs - r.positionMs) > REMOTE_DRIFT_MS) {
    eng.seek(r.positionMs);
    set({ positionMs: r.positionMs });
  }
  const playing = s.status === 'playing' || s.status === 'buffering' || s.status === 'loading';
  if (r.isPlaying && !playing) {
    set({ status: 'loading' });
    void eng.play();
  } else if (!r.isPlaying && playing) {
    eng.pause();
    set({ status: 'paused' });
  }
}

/** Call inside a user gesture (e.g. "Join Jam") so remote-driven playback may start. */
export function unlockPlayback(): void {
  getEngine().unlock();
}

// ── Engine wiring ────────────────────────────────────────────────────────────────

let engine: PlaybackEngine | null = null;
let engineFactory: () => PlaybackEngine = () => {
  throw new Error('No playback engine configured');
};

/** Installs the engine factory (real AudioEngine in the app, a fake in tests). */
export function configureEngine(factory: () => PlaybackEngine): void {
  engineFactory = factory;
  engine = null;
}

function getEngine(): PlaybackEngine {
  if (!engine) {
    engine = engineFactory();
    const s = usePlayerStore.getState();
    engine.setCallbacks(callbacks);
    engine.setVolume(s.volume, s.muted);
    engine.setRate(s.rate);
    engine.setCrossfade(s.crossfadeSec * 1000);
    engine.setEq(eqGains(s.eqPreset));
  }
  return engine;
}

// ── Stream URLs (short-lived; cached until shortly before expiry) ───────────────

const streamCache = new Map<string, StreamResponse>();
const freshFor = (s: StreamResponse, ms: number) => Date.parse(s.expiresAt) - Date.now() > ms;

async function resolveStream(trackId: string, quality: QualityPref): Promise<StreamResponse> {
  const key = `${trackId}:${quality}`;
  const hit = streamCache.get(key);
  if (hit && freshFor(hit, 90_000)) return hit;
  // Downloaded tracks play from this device — offline, instantly, and without using data.
  const local = await offlineStream(trackId);
  if (local) return local;
  const s = isEpisodeId(trackId)
    ? await podcastApi.stream(episodeIdOf(trackId))
    : await catalogApi.stream(trackId, quality === 'auto' ? undefined : quality);
  streamCache.set(key, s);
  if (streamCache.size > 50) streamCache.delete(streamCache.keys().next().value!);
  return s;
}

const toSource = (s: StreamResponse): EngineSource => ({
  url: s.url,
  protocol: s.protocol,
  mimeType: s.mimeType,
});

// ── Listening history ───────────────────────────────────────────────────────────

interface Listen {
  trackId: string;
  context: PlayContext | null;
  msPlayed: number;
  lastPos: number;
}
let listen: Listen | null = null;

function beginListen(trackId: string, context: PlayContext | null): void {
  listen = { trackId, context, msPlayed: 0, lastPos: 0 };
}

/** Sends the current listen (if long enough — the server ignores short skips). */
export function flushListen(completed: boolean, keepalive = false): void {
  const l = listen;
  listen = null;
  if (!l || (l.msPlayed < 5000 && !completed) || isEpisodeId(l.trackId)) return;
  void playerApi
    .recordListen(
      { trackId: l.trackId, msPlayed: Math.round(l.msPlayed), completed, context: l.context },
      keepalive,
    )
    .catch(() => undefined);
}

// ── Loading ─────────────────────────────────────────────────────────────────────

let loadSeq = 0;
let retried = false;
/** uid of the track buffered on the engine's second deck. */
let preloadedUid: string | null = null;

const set = (p: Partial<PlayerState>) => usePlayerStore.setState(p);
const get = () => usePlayerStore.getState();

async function loadIndex(
  index: number,
  autoplay: boolean,
  startAtMs = 0,
  isRetry = false,
): Promise<void> {
  const s = get();
  const item = s.items[index];
  if (!item) return;
  const seq = ++loadSeq;
  retried = isRetry;
  flushListen(false);
  set({
    index,
    status: autoplay ? 'loading' : 'paused',
    positionMs: startAtMs,
    bufferedMs: 0,
    durationMs: item.track.durationMs,
    stream: null,
    loaded: false,
  });
  let stream: StreamResponse;
  try {
    stream = await resolveStream(item.track.id, s.quality);
  } catch (e) {
    if (seq !== loadSeq) return;
    unplayable(item.track, e, autoplay);
    return;
  }
  if (seq !== loadSeq) return;
  const eng = getEngine();
  preloadedUid = null;
  eng.load(toSource(stream), { autoplay, startAtMs, loop: get().repeat === 'ONE' });
  beginListen(item.track.id, get().context);
  set({
    loaded: true,
    stream: { trackId: item.track.id, kind: stream.kind },
    durationMs: stream.durationMs ?? item.track.durationMs,
  });
  void preloadNext();
}

function unplayable(track: TrackSummary, e: unknown, autoplay: boolean): void {
  const why =
    e instanceof ApiError && e.code === 'NOT_PLAYABLE'
      ? 'isn’t available right now'
      : 'couldn’t be loaded';
  toast.error(`“${track.title}” ${why}.`);
  const s = get();
  const n = Q.nextIndex(s, 'manual');
  if (autoplay && n !== -1 && n !== s.index) void loadIndex(n, true);
  else set({ status: 'error' });
}

/** Buffers the following track so it can crossfade or start without a gap. */
async function preloadNext(): Promise<void> {
  const s = get();
  const n = Q.nextIndex(s, 'auto');
  const eng = getEngine();
  const item = n === -1 || n === s.index || s.sleep?.mode === 'track' || remote ? null : s.items[n];
  if (!item) {
    preloadedUid = null;
    eng.preload(null);
    return;
  }
  if (preloadedUid === item.uid) return;
  const seq = loadSeq;
  try {
    const stream = await resolveStream(item.track.id, s.quality);
    if (seq !== loadSeq || Q.nextIndex(get(), 'auto') !== n || get().items[n]?.uid !== item.uid)
      return;
    preloadedUid = item.uid;
    eng.preload(toSource(stream));
  } catch {
    preloadedUid = null;
    eng.preload(null);
  }
}

// ── Engine callbacks ────────────────────────────────────────────────────────────

const callbacks: Parameters<PlaybackEngine['setCallbacks']>[0] = {
  onStatus(status) {
    if (get().loaded) set({ status });
  },
  onTime(positionMs, durationMs, bufferedMs) {
    const s = get();
    if (listen && (s.status === 'playing' || s.status === 'buffering')) {
      const delta = positionMs - listen.lastPos;
      if (delta > 0 && delta < 2500) listen.msPlayed += delta;
    }
    if (listen) listen.lastPos = positionMs;
    set({
      positionMs,
      bufferedMs,
      // Some streams report Infinity/0 — keep the catalog duration then.
      ...(durationMs > 0 ? { durationMs } : {}),
    });
  },
  onEnded() {
    flushListen(true);
    const s = get();
    if (remote) {
      set({ status: 'paused' });
      remote.ended(s.index);
      return;
    }
    if (s.sleep?.mode === 'track') {
      set({ sleep: null, status: 'paused' });
      return;
    }
    const n = Q.nextIndex(s, 'auto');
    if (n === -1) {
      set({ status: 'paused', positionMs: 0 });
      getEngine().seek(0);
      getEngine().pause();
      return;
    }
    void loadIndex(n, true);
  },
  onAdvance() {
    flushListen(true);
    const s = get();
    const at = s.items.findIndex((i) => i.uid === preloadedUid);
    const index = at === -1 ? Q.nextIndex(s, 'auto') : at;
    const item = s.items[index];
    preloadedUid = null;
    if (!item) return;
    ++loadSeq;
    beginListen(item.track.id, s.context);
    const cached = streamCache.get(`${item.track.id}:${s.quality}`);
    set({
      index,
      positionMs: 0,
      bufferedMs: 0,
      durationMs: cached?.durationMs ?? item.track.durationMs,
      stream: {
        trackId: item.track.id,
        kind: cached?.kind ?? (item.track.streamKind === 'PREVIEW' ? 'PREVIEW' : 'FULL'),
      },
      loaded: true,
      status: 'playing',
    });
    void preloadNext();
  },
  onError(err) {
    const s = get();
    if (err.code === 'blocked') {
      set({ status: 'paused' });
      return;
    }
    const item = s.items[s.index];
    if (!item) return;
    if (err.code === 'media' && !retried) {
      // Most often an expired signed URL — fetch a fresh one and resume where we were.
      for (const k of streamCache.keys())
        if (k.startsWith(`${item.track.id}:`)) streamCache.delete(k);
      const wasPlaying = s.status !== 'paused';
      const at = s.positionMs;
      void loadIndex(s.index, wasPlaying, at, true);
      return;
    }
    unplayable(item.track, err, s.status !== 'paused');
  },
  onEqBypass(eqBypassed) {
    set({ eqBypassed });
  },
};

// ── Store ───────────────────────────────────────────────────────────────────────

const safeStorage = createJSONStorage(() => {
  try {
    localStorage.setItem('__sonara_probe__', '1');
    localStorage.removeItem('__sonara_probe__');
    return localStorage;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    };
  }
});

/** Changing the queue may change what plays next — refresh the preload. */
function queueChanged(next: Q.QueueState): void {
  set(next);
  if (get().loaded) void preloadNext();
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (setState, getState) => ({
      ...INITIAL,
      volume: 0.8,
      muted: false,
      rate: 1,
      crossfadeSec: 0,
      eqPreset: 'flat',
      quality: 'auto',

      playTracks(tracks, startIndex = 0, context = null, startAtMs = 0) {
        if (tracks.length === 0) return;
        getEngine().unlock();
        if (remote) {
          remote.playTracks(tracks, startIndex);
          return;
        }
        const q = Q.startQueue(getState(), tracks, startIndex);
        setState({ ...q, context });
        void loadIndex(q.index, true, startAtMs);
      },

      toggle() {
        const s = getState();
        if (s.status === 'playing' || s.status === 'buffering' || s.status === 'loading') s.pause();
        else s.play();
      },

      play() {
        const s = getState();
        getEngine().unlock();
        if (remote) {
          remote.play();
          return;
        }
        if (s.index === -1) return;
        if (!s.loaded) {
          void loadIndex(s.index, true, s.positionMs);
          return;
        }
        setState({ status: 'loading' });
        void getEngine().play();
      },

      pause() {
        if (remote) {
          remote.pause();
          return;
        }
        const s = getState();
        if (!s.loaded) {
          ++loadSeq; // cancel a pending load
          setState({ status: s.index === -1 ? 'idle' : 'paused' });
          return;
        }
        getEngine().pause();
        setState({ status: 'paused' });
      },

      next() {
        if (remote) {
          getEngine().unlock();
          remote.next();
          return;
        }
        const s = getState();
        const n = Q.nextIndex(s, 'manual');
        if (n === -1) return;
        if (skipGuard && !skipGuard(s.items[s.index]?.track ?? null)) return;
        getEngine().unlock();
        void loadIndex(n, true);
      },

      previous() {
        if (remote) {
          getEngine().unlock();
          remote.previous();
          return;
        }
        const s = getState();
        const p = Q.previousIndex(s, s.positionMs);
        getEngine().unlock();
        if (p === 'restart') {
          if (s.loaded) {
            getEngine().seek(0);
            setState({ positionMs: 0 });
          } else setState({ positionMs: 0 });
          return;
        }
        void loadIndex(p, true);
      },

      jumpTo(index) {
        if (!getState().items[index]) return;
        getEngine().unlock();
        if (remote) {
          remote.jumpTo(index);
          return;
        }
        void loadIndex(index, true);
      },

      seek(ms) {
        const s = getState();
        const clamped = Math.max(0, Math.min(ms, s.durationMs || ms));
        if (remote) {
          remote.seek(clamped);
          return;
        }
        setState({ positionMs: clamped });
        if (s.loaded) getEngine().seek(clamped);
        if (listen) listen.lastPos = clamped;
      },

      seekBy(delta) {
        getState().seek(getState().positionMs + delta);
      },

      setVolume(v) {
        const volume = Math.min(1, Math.max(0, v));
        setState({ volume, muted: volume === 0 ? getState().muted : false });
        getEngine().setVolume(volume, getState().muted);
      },

      toggleMute() {
        const muted = !getState().muted;
        setState({ muted });
        getEngine().setVolume(getState().volume, muted);
      },

      setRate(rate) {
        setState({ rate });
        getEngine().setRate(rate);
      },

      toggleShuffle() {
        if (remote) return remoteOnly();
        queueChanged(Q.setShuffle(getState(), !getState().shuffle));
      },

      cycleRepeat() {
        if (remote) return remoteOnly();
        const repeat = Q.cycleRepeat(getState().repeat);
        setState({ repeat });
        if (getState().loaded) getEngine().setLoop(repeat === 'ONE');
        if (getState().loaded) void preloadNext();
      },

      setCrossfade(sec) {
        const crossfadeSec = Math.min(MAX_CROSSFADE_S, Math.max(0, Math.round(sec)));
        setState({ crossfadeSec });
        getEngine().setCrossfade(crossfadeSec * 1000);
      },

      setEqPreset(eqPreset) {
        if (!(eqPreset in EQ_PRESETS)) return;
        setState({ eqPreset });
        const eng = getEngine();
        eng.unlock();
        eng.setEq(eqGains(eqPreset));
      },

      setQuality(quality) {
        setState({ quality });
      },

      playNext(tracks) {
        if (remote) return remote.addToQueue(tracks);
        const wasEmpty = getState().index === -1;
        queueChanged(Q.playNext(getState(), tracks));
        if (wasEmpty) getState().jumpTo(0);
      },

      addToQueue(tracks) {
        if (remote) return remote.addToQueue(tracks);
        const wasEmpty = getState().index === -1;
        queueChanged(Q.addToQueue(getState(), tracks));
        if (wasEmpty) getState().jumpTo(0);
      },

      remove(uid) {
        if (remote) return remoteOnly();
        const s = getState();
        const removingCurrent = s.items[s.index]?.uid === uid;
        const next = Q.removeItem(s, uid);
        queueChanged(next);
        if (!removingCurrent) return;
        if (next.index === -1) {
          getEngine().stop();
          flushListen(false);
          setState({ ...INITIAL, context: null, shuffle: s.shuffle, repeat: s.repeat });
        } else {
          void loadIndex(next.index, s.status === 'playing' || s.status === 'buffering');
        }
      },

      move(from, to) {
        if (remote) return remoteOnly();
        queueChanged(Q.moveItem(getState(), from, to));
      },

      clearUpcoming() {
        if (remote) return remoteOnly();
        queueChanged(Q.clearUpcoming(getState()));
      },

      setSleep(sleep) {
        setState({ sleep });
        if (getState().loaded) void preloadNext();
      },

      hydrate(saved) {
        // Never override something the user already started in this tab.
        if (getState().index !== -1 || saved.tracks.length === 0) return;
        const items = Q.toItems(saved.tracks);
        const index = Math.min(Math.max(saved.currentIndex, 0), items.length - 1);
        setState({
          items,
          original: items,
          index,
          shuffle: saved.shuffle,
          repeat: saved.repeat,
          context: (saved.context as PlayContext | null) ?? null,
          positionMs: saved.positionMs,
          durationMs: items[index]?.track.durationMs ?? 0,
          status: 'paused',
          loaded: false,
        });
      },

      reset() {
        ++loadSeq;
        preloadedUid = null;
        listen = null;
        engine?.stop();
        setState({ ...INITIAL });
      },
    }),
    {
      name: 'sonara:player',
      version: 1,
      storage: safeStorage,
      partialize: (s) => ({
        volume: s.volume,
        muted: s.muted,
        rate: s.rate,
        crossfadeSec: s.crossfadeSec,
        eqPreset: s.eqPreset,
        quality: s.quality,
      }),
    },
  ),
);

/** Read player state with a selector, e.g. `usePlayer((s) => s.status)`. */
export const usePlayer = usePlayerStore;

/** Current track (or null). */
export const selectCurrent = (s: PlayerState): TrackSummary | null =>
  s.items[s.index]?.track ?? null;
export const selectIsPlaying = (s: PlayerState): boolean =>
  s.status === 'playing' || s.status === 'buffering' || s.status === 'loading';

/** Test hook: clear module-level caches between tests. */
export function __resetPlayerInternals(): void {
  remote = null;
  skipGuard = null;
  streamCache.clear();
  loadSeq = 0;
  retried = false;
  preloadedUid = null;
  listen = null;
  engine = null;
}

/** Gently fades out and pauses the current track (sleep timer). */
export function fadeOutCurrent(ms: number): void {
  engine?.fadeOutAndPause(ms);
}
