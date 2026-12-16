import { isBrowser } from './env.js';

export interface CodecSupport {
  mp3: boolean;
  aac: boolean;
  opus: boolean;
  ogg: boolean;
  /** Native HLS playback in <audio> (Safari, iOS, some Android browsers). */
  nativeHls: boolean;
}

const NONE: CodecSupport = { mp3: false, aac: false, opus: false, ogg: false, nativeHls: false };

const can = (el: HTMLMediaElement, type: string): boolean => {
  try {
    return el.canPlayType(type) !== '';
  } catch {
    return false;
  }
};

export function detectCodecs(): CodecSupport {
  if (!isBrowser() || typeof document === 'undefined') return NONE;
  let el: HTMLAudioElement;
  try {
    el = document.createElement('audio');
  } catch {
    return NONE;
  }
  if (typeof el.canPlayType !== 'function') return NONE;
  return {
    mp3: can(el, 'audio/mpeg'),
    aac: can(el, 'audio/mp4; codecs="mp4a.40.2"') || can(el, 'audio/aac'),
    opus: can(el, 'audio/ogg; codecs="opus"') || can(el, 'audio/webm; codecs="opus"'),
    ogg: can(el, 'audio/ogg; codecs="vorbis"'),
    nativeHls: can(el, 'application/vnd.apple.mpegurl') || can(el, 'application/x-mpegURL'),
  };
}

/** Whether hls.js (MSE-based) can run here. Checked separately so we only load it when needed. */
export function hasMediaSource(): boolean {
  if (!isBrowser()) return false;
  const w = window as typeof window & { ManagedMediaSource?: unknown };
  return typeof w.MediaSource === 'function' || typeof w.ManagedMediaSource === 'function';
}

export type HlsStrategy = 'native' | 'hls.js' | 'unsupported';

/** Prefer native HLS (required on iOS) and fall back to hls.js where MSE exists. */
export function pickHlsStrategy(codecs: CodecSupport = detectCodecs()): HlsStrategy {
  if (codecs.nativeHls) return 'native';
  if (hasMediaSource()) return 'hls.js';
  return 'unsupported';
}
