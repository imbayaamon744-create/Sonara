import { getAudioContextCtor, isBrowser } from './env.js';

const GESTURE_EVENTS = ['pointerdown', 'touchend', 'keydown', 'click'] as const;

/** A tiny silent WAV used to prime HTMLAudioElement playback on iOS. */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

let audioContext: AudioContext | null = null;
let unlocked = false;

/** Lazily creates a single shared AudioContext (null if unsupported). Never throws. */
export function getSharedAudioContext(): AudioContext | null {
  if (audioContext) return audioContext;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    audioContext = new Ctor();
  } catch {
    audioContext = null;
  }
  return audioContext;
}

export const isAudioUnlocked = (): boolean => unlocked;

/** Resume a suspended / interrupted context (iOS suspends on calls, Siri, backgrounding). */
export async function resumeAudioContext(): Promise<void> {
  const ctx = audioContext;
  if (!ctx) return;
  // 'interrupted' is WebKit-only (phone calls, Siri); compare as string for portability.
  const state: string = ctx.state;
  if (state === 'suspended' || state === 'interrupted') {
    try {
      await ctx.resume();
    } catch {
      /* resume can reject outside a gesture; the next gesture retries */
    }
  }
}

/**
 * Registers one-shot listeners that unlock audio on the first user gesture.
 * We never call .play() on real content here — only a silent clip, inside the gesture.
 * Returns a cleanup function.
 */
export function installAudioUnlock(onUnlock?: () => void): () => void {
  if (!isBrowser() || typeof document === 'undefined') return () => undefined;

  const handler = (): void => {
    void resumeAudioContext();
    if (!unlocked) {
      try {
        const el = new Audio();
        el.src = SILENT_WAV;
        el.muted = true;
        // Older engines return undefined instead of a Promise — normalise both.
        Promise.resolve(el.play()).catch(() => undefined);
      } catch {
        /* ignore — older browsers */
      }
      unlocked = true;
      onUnlock?.();
    }
  };

  const onVisible = (): void => {
    if (document.visibilityState === 'visible') void resumeAudioContext();
  };

  for (const evt of GESTURE_EVENTS) {
    document.addEventListener(evt, handler, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    for (const evt of GESTURE_EVENTS) {
      document.removeEventListener(evt, handler, { capture: true });
    }
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Test helper. */
export function __resetAudioUnlockForTests(): void {
  audioContext = null;
  unlocked = false;
}
