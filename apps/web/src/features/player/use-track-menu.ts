import type { TrackSummary } from '@sonara/shared';
import {
  ArrowDownCircle,
  CircleX,
  Disc3,
  Flag,
  Heart,
  HeartOff,
  Link2,
  ListEnd,
  ListPlus,
  ListStart,
  Plus,
  Radio,
  Trash2,
  User,
} from 'lucide-react';
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MenuAction } from '@/components/ui/menu';
import {
  useAddToPlaylist,
  useCreatePlaylist,
  useEditablePlaylists,
  useToggleSaved,
} from '@/features/library/hooks';
import { copyLink } from '@/lib/share';
import { toast } from '@/lib/toast';
import { useReport } from '@/features/reports/report-store';
import { useSession } from '@/features/auth/hooks';
import {
  DownloadError,
  downloadTrack,
  isDownloaded,
  offlineSupported,
  removeDownload,
} from '@/features/offline/offline-store';
import { ApiError } from '@/lib/api';
import { usePlayer } from './player-store';
import { usePlayActions } from './use-play-actions';
import { albumHref, artistHref, episodeIdOf, isEpisodeId } from '@/lib/episode-track';

export interface TrackMenuOptions {
  /** Shown inside the queue: adds "Remove from queue". */
  queueUid?: string;
  /** Whether the track is in Liked Songs (adds the save / remove item when known). */
  liked?: boolean;
  /** Extra items (e.g. "Remove from this playlist") placed after the library actions. */
  extra?: MenuAction[];
}

/** Standard track actions, shared by every track list, the queue and the context menus. */
export function useTrackMenu() {
  const navigate = useNavigate();
  const { startRadio } = usePlayActions();
  const toggleLike = useToggleSaved('track');
  const playlists = useEditablePlaylists();
  const addToPlaylist = useAddToPlaylist();
  const createPlaylist = useCreatePlaylist();
  const { user } = useSession();

  return useCallback(
    (track: TrackSummary, opts: TrackMenuOptions = {}): MenuAction[] => {
      const { playNext, addToQueue, remove } = usePlayer.getState();
      const playable = track.streamKind !== 'NONE';
      const episode = isEpisodeId(track.id);
      const items: MenuAction[] = [
        {
          id: 'play-next',
          label: 'Play next',
          icon: ListStart,
          disabled: !playable,
          onSelect: () => {
            playNext([track]);
            toast.success('Playing next');
          },
        },
        {
          id: 'add-queue',
          label: 'Add to queue',
          icon: ListEnd,
          disabled: !playable,
          onSelect: () => {
            addToQueue([track]);
            toast.success('Added to queue');
          },
        },
      ];
      if (opts.queueUid) {
        const uid = opts.queueUid;
        items.push({
          id: 'remove-queue',
          label: 'Remove from queue',
          icon: Trash2,
          onSelect: () => remove(uid),
        });
      }
      items.push({ kind: 'separator', id: 'sep-lib' });
      if (opts.liked !== undefined && !episode) {
        const liked = opts.liked;
        items.push({
          id: 'like',
          label: liked ? 'Remove from Liked Songs' : 'Save to Liked Songs',
          icon: liked ? HeartOff : Heart,
          onSelect: () => toggleLike(track.id, liked),
        });
      }
      if (!episode)
        items.push({
          kind: 'submenu',
          id: 'add-playlist',
          label: 'Add to playlist',
          icon: ListPlus,
          items: [
            {
              id: 'new-playlist',
              label: 'New playlist',
              icon: Plus,
              onSelect: () => createPlaylist.mutate({ title: track.title, trackIds: [track.id] }),
            },
            ...(playlists.length ? [{ kind: 'separator' as const, id: 'sep-pl' }] : []),
            ...playlists.slice(0, 50).map((p) => ({
              id: `pl-${p.id}`,
              label: p.title,
              onSelect: () => addToPlaylist.mutate({ playlist: p, trackIds: [track.id] }),
            })),
          ],
        });
      if (!episode && track.streamKind === 'FULL' && offlineSupported() && user) {
        const saved = isDownloaded(track.id);
        items.push(
          saved
            ? {
                id: 'download',
                label: 'Remove download',
                icon: CircleX,
                onSelect: () =>
                  void removeDownload(track.id).then(() => toast.success('Removed from downloads')),
              }
            : {
                id: 'download',
                label: user.plan === 'PREMIUM' ? 'Download' : 'Download (Premium)',
                icon: ArrowDownCircle,
                onSelect: () => {
                  if (user.plan !== 'PREMIUM') {
                    toast.info('Downloads are part of Premium.');
                    return;
                  }
                  const id = toast.loading(`Downloading “${track.title}”…`);
                  downloadTrack(track, user.id).then(
                    () => toast.success('Downloaded — it plays offline now.', { id }),
                    (e: unknown) =>
                      toast.error(
                        e instanceof DownloadError || e instanceof ApiError
                          ? e.message
                          : 'The download failed. Try again.',
                        { id },
                      ),
                  );
                },
              },
        );
      }
      items.push(...(opts.extra ?? []));
      if (!episode)
        items.push({
          id: 'radio',
          label: 'Go to song radio',
          icon: Radio,
          onSelect: () => void startRadio(`track:${track.id}`),
        });
      items.push({ kind: 'separator', id: 'sep-nav' });
      const artist = track.artists[0];
      if (artist) {
        items.push({
          id: 'artist',
          label: episode ? 'Go to show' : 'Go to artist',
          icon: User,
          onSelect: () => navigate(artistHref(track, artist.id)),
        });
      }
      const href = albumHref(track);
      if (href) {
        items.push(
          {
            id: 'album',
            label: episode ? 'Go to episode' : 'Go to album',
            icon: Disc3,
            onSelect: () => navigate(href),
          },
          {
            id: 'share',
            label: episode ? 'Copy episode link' : 'Copy song link',
            icon: Link2,
            onSelect: () => void copyLink(href),
          },
        );
      }
      items.push({ kind: 'separator', id: 'sep-report' });
      items.push({
        id: 'report',
        label: episode ? 'Report episode' : 'Report song',
        icon: Flag,
        onSelect: () =>
          useReport.getState().openReport({
            type: episode ? 'EPISODE' : 'TRACK',
            id: episode ? episodeIdOf(track.id) : track.id,
            label: track.title,
          }),
      });
      return items;
    },
    [navigate, startRadio, toggleLike, playlists, addToPlaylist, createPlaylist, user],
  );
}
