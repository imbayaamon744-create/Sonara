import {
  setMediaActionHandlers,
  setMediaMetadata,
  setPlaybackState,
  setPositionState,
} from '@sonara/platform';
import { artworkSrcSet } from '@/lib/artwork-url';
import { selectCurrent, selectIsPlaying, usePlayerStore } from './player-store';

const artwork = (url: string | null | undefined) => {
  if (!url) return [];
  const set = artworkSrcSet(url);
  const sized = set
    ? set.split(',').map((part) => {
        const [src, w] = part.trim().split(/\s+/);
        const px = (w ?? '').replace('w', '');
        return { src: src!, sizes: px ? `${px}x${px}` : undefined };
      })
    : [];
  return sized.length ? sized : [{ src: url, sizes: '512x512' }];
};

/** Lock-screen / notification / hardware media-key integration. Returns a cleanup. */
export function startMediaSession(): () => void {
  const actions = () => usePlayerStore.getState();
  const cleanupHandlers = setMediaActionHandlers({
    play: () => actions().play(),
    pause: () => actions().pause(),
    stop: () => actions().pause(),
    previoustrack: () => actions().previous(),
    nexttrack: () => actions().next(),
    seekbackward: (d) => actions().seekBy(-(d.seekOffset ?? 10) * 1000),
    seekforward: (d) => actions().seekBy((d.seekOffset ?? 10) * 1000),
    seekto: (d) => {
      if (d.seekTime != null) actions().seek(d.seekTime * 1000);
    },
  });

  let lastTrackId: string | null = null;
  let lastPositionPush = 0;
  const unsub = usePlayerStore.subscribe((s, prev) => {
    const track = selectCurrent(s);
    if ((track?.id ?? null) !== lastTrackId) {
      lastTrackId = track?.id ?? null;
      setMediaMetadata(
        track
          ? {
              title: track.title,
              artist: track.artists.map((a) => a.name).join(', '),
              album: track.album?.title,
              artwork: artwork(track.album?.imageUrl),
            }
          : null,
      );
    }
    if (s.status !== prev.status) {
      setPlaybackState(!track ? 'none' : selectIsPlaying(s) ? 'playing' : 'paused');
    }
    const now = Date.now();
    const jumped = Math.abs(s.positionMs - prev.positionMs) > 2000;
    if (track && s.loaded && (jumped || now - lastPositionPush > 5000 || s.rate !== prev.rate)) {
      lastPositionPush = now;
      setPositionState({
        duration: s.durationMs / 1000,
        position: s.positionMs / 1000,
        playbackRate: s.rate,
      });
    }
  });
  return () => {
    unsub();
    cleanupHandlers();
  };
}
