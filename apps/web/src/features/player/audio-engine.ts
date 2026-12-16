import {
  getSharedAudioContext,
  isIOS,
  pickHlsStrategy,
  resumeAudioContext,
} from '@sonara/platform';
import type Hls from 'hls.js';
import { EQ_BANDS } from './eq-presets';
import type { EngineCallbacks, EngineSource, LoadOptions, PlaybackEngine } from './engine-types';

const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

const noop: EngineCallbacks = {
  onStatus: () => undefined,
  onTime: () => undefined,
  onEnded: () => undefined,
  onAdvance: () => undefined,
  onError: () => undefined,
  onEqBypass: () => undefined,
};

const ms = (s: number): number => (Number.isFinite(s) ? Math.round(s * 1000) : 0);

/**
 * One persistent <audio> element. Elements are reused rather than recreated because iOS only
 * lets an element start playing on its own once it has been started inside a user gesture.
 */
class Deck {
  readonly el: HTMLAudioElement;
  /** Gain for fades (only when routed through Web Audio). */
  gain: GainNode | null = null;
  hls: Hls | null = null;
  src: EngineSource | null = null;
  /** 0..1 fade multiplier for the element-volume path. */
  fade = 1;
  fadeTimer: ReturnType<typeof setInterval> | null = null;
  /** Load generation, so late events from a previous source are ignored. */
  gen = 0;

  constructor(readonly routed: boolean) {
    this.el = new Audio();
    this.el.preload = 'auto';
    if (routed) this.el.crossOrigin = 'anonymous';
    // Keep pitch natural when the speed changes (prefixed in older Safari / Firefox).
    const el = this.el as HTMLAudioElement & { webkitPreservesPitch?: boolean };
    el.preservesPitch = true;
    el.webkitPreservesPitch = true;
  }

  reset(): void {
    this.gen++;
    this.clearFade();
    this.hls?.destroy();
    this.hls = null;
    this.src = null;
    this.el.loop = false;
    try {
      this.el.pause();
      this.el.removeAttribute('src');
      this.el.load();
    } catch {
      /* jsdom / old engines */
    }
  }

  clearFade(): void {
    if (this.fadeTimer) clearInterval(this.fadeTimer);
    this.fadeTimer = null;
  }

  bufferedEnd(): number {
    const b = this.el.buffered;
    const t = this.el.currentTime;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) >= t) return b.end(i);
    return b.length ? b.end(b.length - 1) : 0;
  }
}

/**
 * HTML5 audio engine with two decks (crossfade / near-gapless hand-off), optional Web Audio
 * equaliser, HLS (native on Safari/iOS, hls.js elsewhere) and gesture-safe playback.
 *
 * The Web Audio graph is only used while the equaliser is on: routing media through an
 * AudioContext requires CORS on every audio host and pauses in the background on iOS.
 */
export class AudioEngine implements PlaybackEngine {
  private cb: EngineCallbacks = noop;
  private plain: [Deck, Deck] | null = null;
  private routed: [Deck, Deck] | null = null;
  private current: Deck | null = null;
  private next: Deck | null = null;
  private volume = 1;
  private muted = false;
  private rate = 1;
  private crossfadeMs = 0;
  private eq: readonly number[] | null = null;
  private eqNodes: { input: GainNode; filters: BiquadFilterNode[]; master: GainNode } | null = null;
  private advancing = false;
  /** Whether playback should be running (survives a retry onto another deck). */
  private wantPlay = false;
  /** iOS ignores element.volume, so fades there need Web Audio; otherwise crossfade is a cut. */
  private readonly volumeWritable = !isIOS();

  setCallbacks(cb: EngineCallbacks): void {
    this.cb = cb;
  }

  // ── Decks ──────────────────────────────────────────────────────────────────────

  private pair(routed: boolean): [Deck, Deck] {
    if (routed) {
      if (!this.routed) {
        this.routed = [this.makeDeck(true), this.makeDeck(true)];
        for (const d of this.routed) this.route(d);
      }
      return this.routed;
    }
    this.plain ??= [this.makeDeck(false), this.makeDeck(false)];
    return this.plain;
  }

  private makeDeck(routed: boolean): Deck {
    const d = new Deck(routed);
    const live = (fn: () => void) => () => {
      if (d === this.current) fn();
    };
    d.el.addEventListener(
      'timeupdate',
      live(() => this.onTimeUpdate(d)),
    );
    d.el.addEventListener(
      'progress',
      live(() => this.emitTime(d)),
    );
    d.el.addEventListener(
      'durationchange',
      live(() => this.emitTime(d)),
    );
    d.el.addEventListener(
      'playing',
      live(() => this.cb.onStatus('playing')),
    );
    d.el.addEventListener(
      'waiting',
      live(() => this.cb.onStatus('buffering')),
    );
    d.el.addEventListener(
      'pause',
      live(() => {
        if (!d.el.ended) this.cb.onStatus('paused');
      }),
    );
    d.el.addEventListener(
      'ended',
      live(() => this.onEnded(d)),
    );
    d.el.addEventListener('error', () => this.onDeckError(d));
    return d;
  }

  private ensureGraph(): typeof this.eqNodes {
    if (this.eqNodes) return this.eqNodes;
    const ctx = getSharedAudioContext();
    if (!ctx) return null;
    const input = ctx.createGain();
    const filters = EQ_BANDS.map((freq, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.1;
      f.gain.value = 0;
      return f;
    });
    const master = ctx.createGain();
    let node: AudioNode = input;
    for (const f of filters) {
      node.connect(f);
      node = f;
    }
    node.connect(master);
    master.connect(ctx.destination);
    this.eqNodes = { input, filters, master };
    this.applyVolume();
    return this.eqNodes;
  }

  private route(d: Deck): void {
    const ctx = getSharedAudioContext();
    const graph = this.ensureGraph();
    if (!ctx || !graph) return;
    try {
      const source = ctx.createMediaElementSource(d.el);
      d.gain = ctx.createGain();
      source.connect(d.gain);
      d.gain.connect(graph.input);
    } catch {
      d.gain = null;
    }
  }

  private get useRouting(): boolean {
    return this.eq !== null && getSharedAudioContext() !== null;
  }

  private freeDeck(routed: boolean): Deck {
    const [a, b] = this.pair(routed);
    if (a !== this.current && a !== this.next) return a;
    if (b !== this.current && b !== this.next) return b;
    // Both busy (current + preloaded next): drop the preload.
    const victim = this.next === a ? a : b;
    this.next = null;
    victim.reset();
    return victim;
  }

  // ── Loading ────────────────────────────────────────────────────────────────────

  unlock(): void {
    void resumeAudioContext();
    for (const d of [...(this.plain ?? this.pair(false)), ...(this.routed ?? [])]) {
      if (d === this.current || d.src) continue;
      try {
        d.el.src = SILENT_WAV;
        d.el.muted = true;
        Promise.resolve(d.el.play())
          .then(() => {
            if (!d.src) d.el.pause();
            d.el.muted = false;
          })
          .catch(() => {
            d.el.muted = false;
          });
      } catch {
        /* ignore */
      }
    }
  }

  private async attach(d: Deck, src: EngineSource, startAtMs: number): Promise<boolean> {
    const gen = d.gen;
    d.src = src;
    d.el.loop = false;
    d.el.muted = false;
    d.el.defaultPlaybackRate = this.rate;
    d.el.playbackRate = this.rate;
    if (startAtMs > 0) {
      const seekTo = () => {
        if (d.gen === gen) d.el.currentTime = startAtMs / 1000;
      };
      d.el.addEventListener('loadedmetadata', seekTo, { once: true });
    }
    if (src.protocol === 'hls') {
      const strategy = pickHlsStrategy();
      if (strategy === 'unsupported') {
        this.cb.onError({ code: 'unsupported', message: 'This browser can’t play this stream.' });
        return false;
      }
      if (strategy === 'hls.js') {
        // Audio-only: the light build drops subtitles, alternate audio and DRM (≈ 35% smaller).
        const { default: HlsCtor } = await import('hls.js/light');
        if (d.gen !== gen) return false;
        const hls = new HlsCtor({ maxBufferLength: 30 });
        d.hls = hls;
        hls.on(HlsCtor.Events.ERROR, (_e, data) => {
          if (data.fatal && d.gen === gen) this.onDeckError(d);
        });
        hls.loadSource(src.url);
        hls.attachMedia(d.el);
        return true;
      }
    }
    d.el.src = src.url;
    d.el.load();
    return true;
  }

  load(src: EngineSource, opts: LoadOptions): void {
    this.advancing = false;
    this.wantPlay = opts.autoplay;
    const old = this.current;
    // Reuse the preloaded deck when it already holds this source.
    let deck: Deck;
    if (this.next?.src?.url === src.url && this.next.routed === this.useRouting) {
      deck = this.next;
      this.next = null;
      if (opts.startAtMs) deck.el.currentTime = opts.startAtMs / 1000;
    } else {
      deck = this.freeDeck(this.useRouting);
      deck.reset();
      void this.attach(deck, src, opts.startAtMs ?? 0);
    }
    if (old && old !== deck) old.reset();
    this.current = deck;
    deck.el.loop = !!opts.loop;
    this.setDeckFade(deck, 1, 0);
    this.cb.onEqBypass(this.eq !== null && !deck.routed);
    this.cb.onStatus(opts.autoplay ? 'loading' : 'paused');
    if (opts.autoplay) void this.play();
  }

  preload(src: EngineSource | null): void {
    if (!src) {
      if (this.next) {
        this.next.reset();
        this.next = null;
      }
      return;
    }
    if (this.next?.src?.url === src.url) return;
    if (this.next) this.next.reset();
    const deck = this.freeDeck(this.useRouting);
    deck.reset();
    this.next = deck;
    void this.attach(deck, src, 0);
  }

  // ── Transport ──────────────────────────────────────────────────────────────────

  async play(): Promise<void> {
    const d = this.current;
    if (!d) return;
    this.wantPlay = true;
    void resumeAudioContext();
    try {
      await Promise.resolve(d.el.play());
    } catch (e) {
      if (d !== this.current) return;
      const name = e instanceof DOMException ? e.name : '';
      if (name === 'NotAllowedError') {
        this.wantPlay = false;
        this.cb.onStatus('paused');
        this.cb.onError({ code: 'blocked', message: 'Press play to start listening.' });
      }
      // AbortError: superseded by a newer load/pause — not a failure.
    }
  }

  pause(): void {
    this.wantPlay = false;
    this.current?.el.pause();
    if (this.advancing) this.finishAdvanceNow();
  }

  seek(positionMs: number): void {
    const d = this.current;
    if (!d) return;
    if (this.advancing) this.finishAdvanceNow();
    try {
      d.el.currentTime = Math.max(0, positionMs / 1000);
    } catch {
      /* not seekable yet */
    }
    this.emitTime(d);
  }

  stop(): void {
    this.current?.reset();
    this.next?.reset();
    this.current = null;
    this.next = null;
  }

  // ── Settings ───────────────────────────────────────────────────────────────────

  setVolume(volume: number, muted: boolean): void {
    this.volume = Math.min(Math.max(volume, 0), 1);
    this.muted = muted;
    this.applyVolume();
  }

  private applyVolume(): void {
    const v = this.muted ? 0 : this.volume;
    if (this.eqNodes) this.eqNodes.master.gain.value = v;
    for (const d of [...(this.plain ?? []), ...(this.routed ?? [])]) {
      d.el.muted = this.muted;
      this.applyDeckVolume(d);
    }
  }

  private applyDeckVolume(d: Deck): void {
    if (d.routed && d.gain) {
      d.el.volume = 1;
      return; // master gain handles volume, deck gain handles fades
    }
    if (this.volumeWritable) d.el.volume = Math.min(1, Math.max(0, this.volume * d.fade));
  }

  setRate(rate: number): void {
    this.rate = rate;
    for (const d of [this.current, this.next]) {
      if (!d) continue;
      d.el.defaultPlaybackRate = rate;
      d.el.playbackRate = rate;
    }
  }

  setLoop(loop: boolean): void {
    if (this.current) this.current.el.loop = loop;
  }

  setCrossfade(crossfadeMs: number): void {
    this.crossfadeMs = Math.max(0, crossfadeMs);
  }

  setEq(gains: readonly number[] | null): void {
    const wasOn = this.eq !== null;
    this.eq = gains;
    if (gains && getSharedAudioContext()) {
      const graph = this.ensureGraph();
      graph?.filters.forEach((f, i) => (f.gain.value = gains[i] ?? 0));
    } else if (this.eqNodes) {
      for (const f of this.eqNodes.filters) f.gain.value = 0;
    }
    // Move the current track onto the right kind of deck (EQ needs a routed element).
    const d = this.current;
    if (d?.src && wasOn !== (gains !== null) && d.routed !== this.useRouting) {
      const playing = !d.el.paused;
      const at = ms(d.el.currentTime);
      const src = d.src;
      this.next?.reset();
      this.next = null;
      this.load(src, { autoplay: playing, startAtMs: at, loop: d.el.loop });
    } else {
      this.cb.onEqBypass(gains !== null && !!d && !d.routed);
    }
  }

  fadeOutAndPause(durationMs: number): void {
    const d = this.current;
    if (!d) return;
    this.setDeckFade(d, 0, durationMs, () => {
      d.el.pause();
      this.setDeckFade(d, 1, 0);
    });
  }

  // ── Fades / crossfade ──────────────────────────────────────────────────────────

  private setDeckFade(d: Deck, to: number, durationMs: number, done?: () => void): void {
    d.clearFade();
    const ctx = getSharedAudioContext();
    if (d.routed && d.gain && ctx) {
      const g = d.gain.gain;
      const now = ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      if (durationMs <= 0) g.setValueAtTime(to, now);
      else g.linearRampToValueAtTime(to, now + durationMs / 1000);
      d.fade = to;
      if (done) setTimeout(done, durationMs);
      return;
    }
    if (durationMs <= 0 || !this.volumeWritable) {
      d.fade = to;
      this.applyDeckVolume(d);
      if (done) setTimeout(done, Math.max(0, durationMs));
      return;
    }
    const from = d.fade;
    const start = performance.now();
    d.fadeTimer = setInterval(() => {
      const p = Math.min(1, (performance.now() - start) / durationMs);
      d.fade = from + (to - from) * p;
      this.applyDeckVolume(d);
      if (p >= 1) {
        d.clearFade();
        done?.();
      }
    }, 50);
  }

  private nextReady(): boolean {
    const n = this.next;
    return !!n?.src && n.el.readyState >= 2 && !n.el.error;
  }

  private onTimeUpdate(d: Deck): void {
    this.emitTime(d);
    if (this.advancing || !this.crossfadeMs || d.el.loop || d.el.paused) return;
    const remaining = (d.el.duration - d.el.currentTime) * 1000;
    if (!Number.isFinite(remaining)) return;
    if (remaining <= this.crossfadeMs && remaining > 300 && this.nextReady()) {
      this.startAdvance(remaining);
    }
  }

  private startAdvance(fadeMs: number): void {
    const out = this.current;
    const inc = this.next;
    if (!out || !inc) return;
    this.advancing = true;
    this.next = null;
    this.current = inc;
    inc.el.currentTime = 0;
    this.setDeckFade(inc, 0, 0);
    void Promise.resolve(inc.el.play()).catch(() => undefined);
    this.setDeckFade(inc, 1, fadeMs);
    this.setDeckFade(out, 0, fadeMs, () => {
      out.reset();
      this.advancing = false;
    });
    this.outgoing = out;
    this.cb.onAdvance();
  }

  private outgoing: Deck | null = null;

  private finishAdvanceNow(): void {
    this.outgoing?.reset();
    this.outgoing = null;
    this.advancing = false;
    if (this.current) this.setDeckFade(this.current, 1, 0);
  }

  private onEnded(d: Deck): void {
    if (d.el.loop) return;
    if (this.nextReady()) {
      // Gapless hand-off: the next deck is already buffered.
      const inc = this.next!;
      this.next = null;
      this.current = inc;
      d.reset();
      this.setDeckFade(inc, 1, 0);
      inc.el.currentTime = 0;
      void Promise.resolve(inc.el.play()).catch(() => this.cb.onStatus('paused'));
      this.cb.onAdvance();
      return;
    }
    this.cb.onEnded();
  }

  private onDeckError(d: Deck): void {
    if (!d.src) return;
    if (d === this.next) {
      // A failed preload just means no gapless hand-off.
      d.reset();
      this.next = null;
      return;
    }
    if (d !== this.current) return;
    // Equaliser decks need CORS. If that's what failed, retry this track without the EQ.
    if (d.routed) {
      const src = d.src;
      const at = ms(d.el.currentTime);
      const fresh = this.freeDeck(false);
      fresh.reset();
      d.reset();
      this.current = fresh;
      void this.attach(fresh, src, at).then((ok) => {
        if (ok && this.current === fresh && this.wantPlay) void this.play();
      });
      this.cb.onEqBypass(true);
      return;
    }
    this.cb.onError({ code: 'media', message: 'This track couldn’t be loaded.' });
  }

  private emitTime(d: Deck): void {
    this.cb.onTime(ms(d.el.currentTime), ms(d.el.duration), ms(d.bufferedEnd()));
  }
}
