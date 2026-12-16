import {
  detectCodecs,
  hasMediaSource,
  pickHlsStrategy,
  type CodecSupport,
  type HlsStrategy,
} from './codecs.js';
import { getAudioContextCtor, isBrowser, isIOS, isStandalone } from './env.js';
import { hasMediaSession } from './media-session.js';
import { hasServiceWorker } from './service-worker.js';
import { hasWakeLock } from './wake-lock.js';

export interface Capabilities {
  browser: boolean;
  ios: boolean;
  standalone: boolean;
  audioContext: boolean;
  mediaSession: boolean;
  mediaSource: boolean;
  wakeLock: boolean;
  serviceWorker: boolean;
  share: boolean;
  vibrate: boolean;
  codecs: CodecSupport;
  hls: HlsStrategy;
  reducedMotion: boolean;
  forcedColors: boolean;
  prefersDark: boolean;
}

const mq = (query: string): boolean => {
  if (!isBrowser() || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
};

/** Snapshot of every browser capability Sonara depends on. Safe to call anywhere; never throws. */
export function detectCapabilities(): Capabilities {
  const browser = isBrowser();
  const codecs = detectCodecs();
  return {
    browser,
    ios: isIOS(),
    standalone: isStandalone(),
    audioContext: getAudioContextCtor() != null,
    mediaSession: hasMediaSession(),
    mediaSource: hasMediaSource(),
    wakeLock: hasWakeLock(),
    serviceWorker: hasServiceWorker(),
    share: browser && typeof navigator.share === 'function',
    vibrate: browser && typeof navigator.vibrate === 'function',
    codecs,
    hls: pickHlsStrategy(codecs),
    reducedMotion: mq('(prefers-reduced-motion: reduce)'),
    forcedColors: mq('(forced-colors: active)'),
    prefersDark: mq('(prefers-color-scheme: dark)'),
  };
}
