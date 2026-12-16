import {
  SOCKET_EVENTS,
  type CreateJamInput,
  type JamControl,
  type JamState,
  type TrackSummary,
} from '@sonara/shared';
import type { Socket } from 'socket.io-client';
import { create } from 'zustand';
import { api } from '@/lib/api';
import { isEpisodeId } from '@/lib/episode-track';
import { acquireSocket, emitAck, releaseSocket } from '@/lib/socket';
import { toast } from '@/lib/toast';
import {
  applyRemoteState,
  setRemoteControl,
  unlockPlayback,
  usePlayerStore,
} from '@/features/player/player-store';

export type JamStatus = 'idle' | 'joining' | 'active';

interface JamStore {
  status: JamStatus;
  jam: JamState | null;
  /** server clock − local clock, measured from the last message. */
  offsetMs: number;
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
}

export const useJam = create<JamStore>()((set) => ({
  status: 'idle',
  jam: null,
  offsetMs: 0,
  dialogOpen: false,
  setDialogOpen: (dialogOpen) => set({ dialogOpen }),
}));

export const jamApi = {
  create: (body: CreateJamInput) => api<JamState>('/api/jams', { method: 'POST', body }),
  get: (code: string) => api<JamState>(`/api/jams/${encodeURIComponent(code)}`),
  end: (code: string) => api<void>(`/api/jams/${encodeURIComponent(code)}`, { method: 'DELETE' }),
};

export const jamInviteUrl = (code: string) => `/jam/${code}`;

let socket: Socket | null = null;
let detach: (() => void) | null = null;

/** Where the Jam is right now, on the local clock. */
export function expectedPosition(j: JamState, offsetMs: number, now = Date.now()): number {
  return j.isPlaying ? j.positionMs + Math.max(0, now + offsetMs - j.updatedAt) : j.positionMs;
}

function receive(j: JamState): void {
  const cur = useJam.getState().jam;
  if (cur && cur.code === j.code && j.version < cur.version) return; // stale
  const offsetMs = j.serverNow - Date.now();
  useJam.setState({ jam: j, offsetMs, status: 'active' });
  applyRemoteState({
    tracks: j.tracks,
    index: j.index,
    isPlaying: j.isPlaying,
    positionMs: expectedPosition(j, offsetMs),
  });
}

const playable = (tracks: readonly TrackSummary[]) =>
  tracks.filter((t) => t.streamKind !== 'NONE' && !isEpisodeId(t.id));

async function control(c: JamControl): Promise<void> {
  if (!socket) return;
  const r = await emitAck<JamState | null>(socket, SOCKET_EVENTS.jamControl, c);
  if (!r.ok) toast.error(r.message);
  else if (r.data) receive(r.data);
}

async function addTracks(tracks: readonly TrackSummary[]): Promise<JamState | null> {
  if (!socket) return null;
  const ids = playable(tracks)
    .map((t) => t.id)
    .slice(0, 50);
  if (!ids.length) {
    toast.error('Podcasts and unavailable songs can’t be added to a Jam.');
    return null;
  }
  const r = await emitAck<JamState | null>(socket, SOCKET_EVENTS.jamQueueUpdate, {
    op: 'add',
    trackIds: ids,
  });
  if (!r.ok) {
    toast.error(r.message);
    return null;
  }
  if (r.data) receive(r.data);
  return r.data;
}

function localPosition(): number {
  return Math.round(usePlayerStore.getState().positionMs);
}

function installRemote(): void {
  setRemoteControl({
    play: () => void control({ action: 'play', positionMs: localPosition() }),
    pause: () => void control({ action: 'pause', positionMs: localPosition() }),
    next: () => void control({ action: 'next' }),
    previous: () => void control({ action: 'prev' }),
    jumpTo: (index) => void control({ action: 'jump', index }),
    seek: (ms) => void control({ action: 'seek', positionMs: Math.round(ms) }),
    playTracks: (tracks, startIndex) => {
      const before = useJam.getState().jam?.tracks.length ?? 0;
      const wanted = tracks[startIndex];
      void addTracks(wanted ? [wanted, ...tracks.filter((t) => t !== wanted)] : tracks).then(
        (j) => {
          if (j) void control({ action: 'jump', index: before });
        },
      );
    },
    addToQueue: (tracks) =>
      void addTracks(tracks).then((j) => {
        if (j) toast.success('Added to the Jam');
      }),
    ended: (index) => void control({ action: 'next', fromIndex: index }),
  });
}

function attach(code: string): void {
  detach?.();
  const s = acquireSocket();
  socket = s;
  const onState = (j: JamState) => receive(j);
  const onEnded = ({ code: ended }: { code: string }) => {
    // The host's own tab has already cleaned up by the time this arrives.
    if (ended !== useJam.getState().jam?.code) return;
    cleanup();
    toast('The host ended the Jam.');
  };
  // After a dropped connection, rejoin so this tab gets the room's broadcasts again.
  const onReconnect = () => {
    if (useJam.getState().status !== 'active') return;
    void emitAck<JamState>(s, SOCKET_EVENTS.jamJoin, { code }).then((r) => {
      if (r.ok) receive(r.data);
      else {
        cleanup();
        toast.error(r.message);
      }
    });
  };
  s.on(SOCKET_EVENTS.jamState, onState);
  s.on(SOCKET_EVENTS.jamEnded, onEnded);
  s.io.on('reconnect', onReconnect);
  detach = () => {
    s.off(SOCKET_EVENTS.jamState, onState);
    s.off(SOCKET_EVENTS.jamEnded, onEnded);
    s.io.off('reconnect', onReconnect);
    releaseSocket();
    socket = null;
    detach = null;
  };
}

function cleanup(): void {
  setRemoteControl(null);
  detach?.();
  useJam.setState({ status: 'idle', jam: null });
  // Keep the last song loaded but stop it, so nothing keeps playing out of sync.
  usePlayerStore.getState().pause();
}

async function join(code: string): Promise<boolean> {
  attach(code);
  const r = await emitAck<JamState>(socket!, SOCKET_EVENTS.jamJoin, { code });
  if (!r.ok) {
    cleanup();
    toast.error(r.message);
    return false;
  }
  installRemote();
  receive(r.data);
  return true;
}

/** Starts a Jam from what's playing now. Call from a click (unlocks audio on iOS). */
export async function startJam(): Promise<boolean> {
  unlockPlayback();
  useJam.setState({ status: 'joining' });
  const p = usePlayerStore.getState();
  const tracks = p.items.map((i) => i.track);
  const ids = tracks.filter((t) => !isEpisodeId(t.id)).map((t) => t.id);
  const current = p.items[p.index]?.track;
  const index = current && !isEpisodeId(current.id) ? ids.indexOf(current.id) : 0;
  try {
    const j = await jamApi.create({
      trackIds: ids.slice(0, 500),
      index: Math.max(0, index),
      positionMs: Math.round(p.positionMs),
      isPlaying: p.status === 'playing' || p.status === 'buffering',
    });
    return await join(j.code);
  } catch (e) {
    useJam.setState({ status: 'idle' });
    toast.error(e instanceof Error ? e.message : 'Couldn’t start a Jam.');
    return false;
  }
}

/** Joins someone's Jam. Call from a click (unlocks audio on iOS). */
export async function joinJam(code: string): Promise<boolean> {
  unlockPlayback();
  const cur = useJam.getState().jam;
  if (cur?.code === code) return true;
  if (cur) await leaveJam();
  useJam.setState({ status: 'joining' });
  return join(code.toUpperCase());
}

export async function leaveJam(): Promise<void> {
  const s = socket;
  if (s) await emitAck(s, SOCKET_EVENTS.jamLeave);
  cleanup();
}

export async function endJam(): Promise<void> {
  const j = useJam.getState().jam;
  if (!j) return;
  // Clean up first so this tab doesn't treat its own "ended" broadcast as news.
  cleanup();
  await jamApi.end(j.code).catch(() => undefined);
}

/** Signing out: drop the session locally (the server keeps it until it ends or expires). */
export function resetJam(): void {
  if (useJam.getState().status !== 'idle') cleanup();
}
