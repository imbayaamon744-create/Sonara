import type { TrackSummary } from '@sonara/shared';

export type RepeatMode = 'OFF' | 'ALL' | 'ONE';

/** One entry in the queue. `uid` keeps duplicates distinct for React keys and drag-and-drop. */
export interface QueueItem {
  uid: string;
  track: TrackSummary;
}

export interface QueueState {
  /** Play order (already shuffled when shuffle is on). */
  items: QueueItem[];
  /** The original (unshuffled) order, so turning shuffle off restores it. */
  original: QueueItem[];
  index: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

let uidCounter = 0;
export const newUid = (): string => `q${Date.now().toString(36)}${(++uidCounter).toString(36)}`;

export const toItems = (tracks: readonly TrackSummary[]): QueueItem[] =>
  tracks.map((track) => ({ uid: newUid(), track }));

export const EMPTY_QUEUE: QueueState = {
  items: [],
  original: [],
  index: -1,
  shuffle: false,
  repeat: 'OFF',
};

/** Fisher–Yates with an injectable RNG (deterministic in tests). */
export function shuffled<T>(list: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Starts a new queue. With shuffle on, the chosen track plays first and the rest are shuffled. */
export function startQueue(
  q: QueueState,
  tracks: readonly TrackSummary[],
  startIndex: number,
  rng?: () => number,
): QueueState {
  const original = toItems(tracks);
  const start = Math.min(Math.max(startIndex, 0), original.length - 1);
  if (!q.shuffle || original.length < 2) return { ...q, items: original, original, index: start };
  const first = original[start]!;
  const rest = shuffled(
    original.filter((_, i) => i !== start),
    rng,
  );
  return { ...q, items: [first, ...rest], original, index: 0 };
}

export function setShuffle(q: QueueState, on: boolean, rng?: () => number): QueueState {
  if (on === q.shuffle) return q;
  const current = q.items[q.index];
  if (on) {
    // Keep history (already played) in place, shuffle only what's upcoming.
    const played = q.items.slice(0, q.index + 1);
    const upcoming = shuffled(q.items.slice(q.index + 1), rng);
    return { ...q, shuffle: true, original: q.items, items: [...played, ...upcoming] };
  }
  // Restore the original order, including anything added while shuffled (appended in place).
  const inQueue = new Set(q.items.map((i) => i.uid));
  const restored = q.original.filter((i) => inQueue.has(i.uid));
  const known = new Set(restored.map((i) => i.uid));
  for (const i of q.items) if (!known.has(i.uid)) restored.push(i);
  const index = current ? restored.findIndex((i) => i.uid === current.uid) : -1;
  return { ...q, shuffle: false, items: restored, original: restored, index };
}

export const cycleRepeat = (r: RepeatMode): RepeatMode =>
  r === 'OFF' ? 'ALL' : r === 'ALL' ? 'ONE' : 'OFF';

/**
 * Index after the current track ends (auto) or the user presses Next (manual).
 * Repeat-one only loops on auto-advance; Next always moves on. Returns -1 at the end.
 */
export function nextIndex(q: QueueState, reason: 'auto' | 'manual'): number {
  if (q.items.length === 0) return -1;
  if (reason === 'auto' && q.repeat === 'ONE') return q.index;
  if (q.index + 1 < q.items.length) return q.index + 1;
  return q.repeat === 'OFF' ? -1 : 0;
}

/** Previous: restart the track if more than 3 s in, else go back (wrapping with repeat-all). */
export function previousIndex(q: QueueState, positionMs: number): number | 'restart' {
  if (positionMs > 3000 || q.items.length === 0) return 'restart';
  if (q.index > 0) return q.index - 1;
  return q.repeat === 'ALL' ? q.items.length - 1 : 'restart';
}

/** Insert right after the current track. */
export function playNext(q: QueueState, tracks: readonly TrackSummary[]): QueueState {
  const add = toItems(tracks);
  const at = q.index + 1;
  const items = [...q.items.slice(0, at), ...add, ...q.items.slice(at)];
  const index = q.index === -1 ? 0 : q.index;
  return { ...q, items, original: q.shuffle ? [...q.original, ...add] : items, index };
}

/** Append to the end. */
export function addToQueue(q: QueueState, tracks: readonly TrackSummary[]): QueueState {
  const add = toItems(tracks);
  const items = [...q.items, ...add];
  const index = q.index === -1 ? 0 : q.index;
  return { ...q, items, original: q.shuffle ? [...q.original, ...add] : items, index };
}

/** Remove one entry. Removing the current track makes the following one current. */
export function removeItem(q: QueueState, uid: string): QueueState {
  const at = q.items.findIndex((i) => i.uid === uid);
  if (at === -1) return q;
  const items = q.items.filter((i) => i.uid !== uid);
  const original = q.original.filter((i) => i.uid !== uid);
  let index = q.index;
  if (at < q.index) index -= 1;
  else if (at === q.index && index >= items.length) index = items.length - 1;
  return { ...q, items, original: q.shuffle ? original : items, index };
}

/** Move an entry to a new position (drag-and-drop or Move up / Move down). */
export function moveItem(q: QueueState, from: number, to: number): QueueState {
  if (from === to || from < 0 || to < 0 || from >= q.items.length || to >= q.items.length) return q;
  const items = [...q.items];
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved!);
  const current = q.items[q.index];
  const index = current ? items.findIndex((i) => i.uid === current.uid) : q.index;
  return { ...q, items, original: q.shuffle ? q.original : items, index };
}

/** Clear everything after the current track. */
export function clearUpcoming(q: QueueState): QueueState {
  const items = q.items.slice(0, q.index + 1);
  const keep = new Set(items.map((i) => i.uid));
  return { ...q, items, original: q.shuffle ? q.original.filter((i) => keep.has(i.uid)) : items };
}
