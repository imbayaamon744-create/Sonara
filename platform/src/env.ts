/** True when running in a browser-like environment with window + navigator. */
export const isBrowser = (): boolean =>
  typeof window !== 'undefined' && typeof navigator !== 'undefined';

type WebkitWindow = typeof window & { webkitAudioContext?: typeof AudioContext };

/** Returns the AudioContext constructor (including the legacy webkit prefix) or null. */
export function getAudioContextCtor(): typeof AudioContext | null {
  if (!isBrowser()) return null;
  const w = window as WebkitWindow;
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * iOS / iPadOS detection. iPadOS 13+ reports itself as "Macintosh", so we also check
 * for touch support on a Mac UA.
 */
export function isIOS(): boolean {
  if (!isBrowser()) return false;
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

/** True when the app runs as an installed PWA (standalone display mode). */
export function isStandalone(): boolean {
  if (!isBrowser()) return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false;
}
