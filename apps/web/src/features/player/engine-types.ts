export interface EngineSource {
  url: string;
  protocol: 'progressive' | 'hls';
  mimeType: string | null;
}

export type EngineStatus = 'loading' | 'playing' | 'paused' | 'buffering';

export interface EngineError {
  /** blocked: the browser refused to start playback without a gesture. media: load/decode failure. */
  code: 'blocked' | 'media' | 'unsupported';
  message: string;
}

export interface EngineCallbacks {
  onStatus(status: EngineStatus): void;
  onTime(positionMs: number, durationMs: number, bufferedMs: number): void;
  /** The current track finished and nothing preloaded took over. */
  onEnded(): void;
  /** The preloaded track took over (crossfade started, or gapless hand-off at the end). */
  onAdvance(): void;
  onError(err: EngineError): void;
  /** The equaliser couldn't be applied to this track (its server doesn't allow it). */
  onEqBypass(bypassed: boolean): void;
}

export interface LoadOptions {
  autoplay: boolean;
  startAtMs?: number;
  loop?: boolean;
}

/** What the player store needs from an audio backend. The real one is AudioEngine. */
export interface PlaybackEngine {
  setCallbacks(cb: EngineCallbacks): void;
  /** Call inside a user gesture: lets later automatic track changes start on iOS. */
  unlock(): void;
  load(src: EngineSource, opts: LoadOptions): void;
  /** Buffer the next track so it can start without a gap (null clears it). */
  preload(src: EngineSource | null): void;
  play(): Promise<void>;
  pause(): void;
  seek(ms: number): void;
  setVolume(volume: number, muted: boolean): void;
  setRate(rate: number): void;
  setLoop(loop: boolean): void;
  setCrossfade(ms: number): void;
  /** dB gain per band, or null to switch the equaliser off. */
  setEq(gains: readonly number[] | null): void;
  fadeOutAndPause(ms: number): void;
  stop(): void;
}
