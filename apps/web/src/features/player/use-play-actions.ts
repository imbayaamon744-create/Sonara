import type { PlayContext, TrackSummary } from '@sonara/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';
import { catalogApi, catalogKeys } from '@/features/catalog/api';
import { useAccountPreferences } from '@/features/settings/use-preferences';
import { usePlayer } from './player-store';

const playable = (tracks: readonly TrackSummary[], allowExplicit: boolean) =>
  tracks.filter((t) => t.streamKind !== 'NONE' && (allowExplicit || !t.explicit));

/** Start playback of whole collections (album, playlist, artist, radio) from anywhere. */
export function usePlayActions() {
  const qc = useQueryClient();
  const { allowExplicit } = useAccountPreferences();

  const playList = useCallback(
    (tracks: readonly TrackSummary[], startIndex = 0, context: PlayContext | null = null) => {
      const wanted = tracks[startIndex];
      if (wanted?.explicit && !allowExplicit) {
        toast.error('Explicit content is turned off in Settings.');
        return;
      }
      const list = playable(tracks, allowExplicit);
      if (list.length === 0) {
        toast.error('Nothing playable here yet.');
        return;
      }
      // Keep the clicked track selected even after filtering out unplayable ones.
      const at = wanted ? Math.max(0, list.indexOf(wanted)) : 0;
      usePlayer.getState().playTracks(list, at, context);
    },
    [allowExplicit],
  );

  const fail = (e: unknown) =>
    toast.error(e instanceof ApiError ? e.message : 'Couldn’t start playback. Try again.');

  const playAlbum = useCallback(
    async (id: string) => {
      try {
        const a = await qc.fetchQuery({
          queryKey: catalogKeys.album(id),
          queryFn: () => catalogApi.album(id),
        });
        playList(a.tracks, 0, { type: 'album', id });
      } catch (e) {
        fail(e);
      }
    },
    [qc, playList],
  );

  const playPlaylist = useCallback(
    async (id: string) => {
      try {
        const p = await qc.fetchQuery({
          queryKey: catalogKeys.playlist(id),
          queryFn: () => catalogApi.playlist(id),
        });
        playList(
          p.items.map((i) => i.track),
          0,
          { type: 'playlist', id },
        );
      } catch (e) {
        fail(e);
      }
    },
    [qc, playList],
  );

  const playArtist = useCallback(
    async (id: string) => {
      try {
        const a = await qc.fetchQuery({
          queryKey: catalogKeys.artist(id),
          queryFn: () => catalogApi.artist(id),
        });
        playList(a.topTracks, 0, { type: 'artist', id });
      } catch (e) {
        fail(e);
      }
    },
    [qc, playList],
  );

  /** seed: "track:<id>" | "artist:<id>" | "album:<id>" | "genre:<slug>". */
  const startRadio = useCallback(
    async (seed: string) => {
      try {
        const r = await catalogApi.radio(seed);
        playList(r.tracks, 0, { type: 'radio', id: seed });
        toast.success(`Playing ${r.seed.title} Radio`);
      } catch (e) {
        fail(e);
      }
    },
    [playList],
  );

  return useMemo(
    () => ({ playList, playAlbum, playPlaylist, playArtist, startRadio }),
    [playList, playAlbum, playPlaylist, playArtist, startRadio],
  );
}
