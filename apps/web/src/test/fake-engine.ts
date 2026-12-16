import type { TrackSummary } from '@sonara/shared';
import { vi } from 'vitest';
import type {
  EngineCallbacks,
  EngineSource,
  LoadOptions,
  PlaybackEngine,
} from '@/features/player/engine-types';

/** In-memory PlaybackEngine: records calls and lets tests drive engine events. */
export class FakeEngine implements PlaybackEngine {
  cb!: EngineCallbacks;
  loaded: { src: EngineSource; opts: LoadOptions }[] = [];
  preloaded: EngineSource | null = null;
  playing = false;
  position = 0;
  loop = false;
  eq: readonly number[] | null = null;
  volume = { volume: 1, muted: false };
  rate = 1;
  crossfade = 0;
  unlock = vi.fn();
  fadeOutAndPause = vi.fn();

  setCallbacks(cb: EngineCallbacks) {
    this.cb = cb;
  }
  load(src: EngineSource, opts: LoadOptions) {
    this.loaded.push({ src, opts });
    this.position = opts.startAtMs ?? 0;
    this.loop = !!opts.loop;
    this.playing = opts.autoplay;
    if (opts.autoplay) queueMicrotask(() => this.cb.onStatus('playing'));
  }
  preload(src: EngineSource | null) {
    this.preloaded = src;
  }
  play() {
    this.playing = true;
    this.cb.onStatus('playing');
    return Promise.resolve();
  }
  pause() {
    this.playing = false;
    this.cb.onStatus('paused');
  }
  seek(ms: number) {
    this.position = ms;
  }
  setVolume(volume: number, muted: boolean) {
    this.volume = { volume, muted };
  }
  setRate(r: number) {
    this.rate = r;
  }
  setLoop(l: boolean) {
    this.loop = l;
  }
  setCrossfade(ms: number) {
    this.crossfade = ms;
  }
  setEq(g: readonly number[] | null) {
    this.eq = g;
  }
  stop() {
    this.playing = false;
  }
  get lastUrl() {
    return this.loaded.at(-1)?.src.url;
  }
}

let n = 0;
export const track = (title: string, extra: Partial<TrackSummary> = {}): TrackSummary => ({
  id: `t-${title.toLowerCase().replace(/\W+/g, '-')}-${++n}`,
  title,
  durationMs: 180_000,
  explicit: false,
  streamKind: 'FULL',
  popularity: 50,
  artists: [{ id: 'ar1', name: 'Test Artist' }],
  album: { id: 'al1', title: 'Test Album', imageUrl: null },
  ...extra,
});

/** Stream route that serves https://audio.test/<trackId>.mp3 (expiring in an hour). */
export const streamRoute = (kind: 'FULL' | 'PREVIEW' = 'FULL') => ({
  'GET /api/tracks/*/stream': (init: { url: string }) => {
    const id = new URL(init.url).pathname.split('/')[3]!;
    return new Response(
      JSON.stringify({
        trackId: id,
        url: `https://audio.test/${id}.mp3`,
        kind,
        protocol: 'progressive',
        mimeType: 'audio/mpeg',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        durationMs: kind === 'PREVIEW' ? 30_000 : null,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  },
});
