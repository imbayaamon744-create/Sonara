import { isBrowser } from './env.js';

export interface MediaMetadataInput {
  title: string;
  artist: string;
  album?: string;
  artwork?: { src: string; sizes?: string; type?: string }[];
}

export type MediaActionHandlers = Partial<
  Record<MediaSessionAction, ((details: MediaSessionActionDetails) => void) | null>
>;

export const hasMediaSession = (): boolean =>
  isBrowser() && 'mediaSession' in navigator && navigator.mediaSession != null;

export function setMediaMetadata(meta: MediaMetadataInput | null): void {
  if (!hasMediaSession()) return;
  try {
    navigator.mediaSession.metadata =
      meta && typeof MediaMetadata === 'function' ? new MediaMetadata(meta) : null;
  } catch {
    /* ignore */
  }
}

/** Registers handlers, skipping actions the browser doesn't support (throws in some engines). */
export function setMediaActionHandlers(handlers: MediaActionHandlers): () => void {
  if (!hasMediaSession()) return () => undefined;
  const registered: MediaSessionAction[] = [];
  for (const [action, fn] of Object.entries(handlers) as [
    MediaSessionAction,
    MediaActionHandlers[MediaSessionAction],
  ][]) {
    try {
      navigator.mediaSession.setActionHandler(action, fn ?? null);
      registered.push(action);
    } catch {
      /* action not supported in this browser */
    }
  }
  return () => {
    for (const action of registered) {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch {
        /* ignore */
      }
    }
  };
}

export function setPlaybackState(state: MediaSessionPlaybackState): void {
  if (!hasMediaSession()) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    /* ignore */
  }
}

export function setPositionState(state: {
  duration: number;
  position: number;
  playbackRate?: number;
}): void {
  if (!hasMediaSession() || typeof navigator.mediaSession.setPositionState !== 'function') return;
  const { duration, position, playbackRate = 1 } = state;
  if (!Number.isFinite(duration) || duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate,
      position: Math.min(Math.max(position, 0), duration),
    });
  } catch {
    /* ignore */
  }
}
