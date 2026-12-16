import { isBrowser } from './env.js';

export const hasWakeLock = (): boolean =>
  isBrowser() && 'wakeLock' in navigator && navigator.wakeLock != null;

export interface WakeLockHandle {
  release: () => Promise<void>;
  readonly active: boolean;
}

/**
 * Requests a screen wake lock and transparently re-acquires it when the page becomes
 * visible again (browsers release it on tab hide). Returns null when unsupported/denied.
 */
export async function requestWakeLock(): Promise<WakeLockHandle | null> {
  if (!hasWakeLock()) return null;
  let sentinel: WakeLockSentinel | null = null;
  let wanted = true;

  const acquire = async (): Promise<void> => {
    try {
      sentinel = await navigator.wakeLock.request('screen');
    } catch {
      sentinel = null;
    }
  };

  const onVisible = (): void => {
    if (wanted && document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
      void acquire();
    }
  };

  await acquire();
  if (!sentinel) return null;
  document.addEventListener('visibilitychange', onVisible);

  return {
    get active() {
      return sentinel != null && !sentinel.released;
    },
    async release() {
      wanted = false;
      document.removeEventListener('visibilitychange', onVisible);
      try {
        await sentinel?.release();
      } catch {
        /* ignore */
      }
      sentinel = null;
    },
  };
}
