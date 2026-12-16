import type { QueueStateInput } from '@sonara/shared';
import { flushListen, usePlayerStore, type PlayerState } from './player-store';
import { playerApi } from './player-api';

const QUEUE_DEBOUNCE_MS = 1500;
const POSITION_EVERY_MS = 15_000;

export const toPayload = (s: PlayerState): QueueStateInput => ({
  trackIds: s.items.slice(0, 500).map((i) => i.track.id),
  currentIndex: s.index < 500 ? s.index : -1,
  positionMs: Math.max(0, Math.round(s.positionMs)),
  shuffle: s.shuffle,
  repeat: s.repeat,
  context: s.context,
});

/**
 * Keeps the server copy of the queue current: soon after queue edits, every 15 s while playing,
 * on pause, and (best-effort, keepalive) when the page is hidden. Returns a cleanup.
 */
export function startQueueSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastSaved = '';
  let lastPositionSave = 0;

  const save = (keepalive = false) => {
    if (timer) clearTimeout(timer);
    timer = null;
    const s = usePlayerStore.getState();
    if (s.index === -1 && lastSaved === '') return;
    const payload = toPayload(s);
    const key = JSON.stringify(payload);
    if (key === lastSaved) return;
    lastSaved = key;
    lastPositionSave = Date.now();
    void playerApi.saveQueue(payload, keepalive).catch(() => {
      lastSaved = ''; // retry on the next change
    });
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => save(), QUEUE_DEBOUNCE_MS);
  };

  const unsub = usePlayerStore.subscribe((s, prev) => {
    if (
      s.items !== prev.items ||
      s.index !== prev.index ||
      s.shuffle !== prev.shuffle ||
      s.repeat !== prev.repeat
    ) {
      schedule();
    } else if (s.status === 'paused' && prev.status === 'playing') {
      save();
    } else if (s.status === 'playing' && Date.now() - lastPositionSave > POSITION_EVERY_MS) {
      save();
    }
  });

  const onHide = () => {
    if (document.visibilityState === 'hidden') {
      save(true);
      flushListen(false, true);
    }
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);

  return () => {
    unsub();
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onHide);
  };
}
