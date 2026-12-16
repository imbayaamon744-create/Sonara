import { usePlayerStore, type SleepTimer } from './player-store';

export const SLEEP_FADE_MS = 5000;

/** Pauses (with a gentle fade) when a timed sleep timer runs out. Returns a cleanup. */
export function startSleepTimer(fadeOut: (ms: number) => void): () => void {
  const id = setInterval(() => {
    const s = usePlayerStore.getState();
    if (s.sleep?.mode !== 'time' || Date.now() < s.sleep.endsAt) return;
    usePlayerStore.setState({ sleep: null });
    if (s.status === 'playing' || s.status === 'buffering') {
      fadeOut(SLEEP_FADE_MS);
      setTimeout(() => usePlayerStore.getState().pause(), SLEEP_FADE_MS + 50);
    }
  }, 1000);
  return () => clearInterval(id);
}

export function sleepLabel(sleep: SleepTimer, now = Date.now()): string | null {
  if (!sleep) return null;
  if (sleep.mode === 'track') return 'End of track';
  const min = Math.max(1, Math.ceil((sleep.endsAt - now) / 60_000));
  return `${min} min left`;
}
