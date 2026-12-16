import { formatDuration, type PlaylistDetail, type TrackSummary } from '@sonara/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Flag,
  Globe,
  Link2,
  ListEnd,
  ListMusic,
  Lock,
  Pencil,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { CollectionPlayButton, SaveButton } from '@/components/page/actions';
import { IconButton } from '@/components/ui/icon-button';
import { ActionMenuButton, type MenuAction } from '@/components/ui/menu';
import { useSession } from '@/features/auth/hooks';
import { catalogApi, catalogKeys } from '@/features/catalog/api';
import { TrackList, VIRTUALIZE_AFTER } from '@/features/catalog/TrackList';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { usePlayer } from '@/features/player/player-store';
import { usePlayActions } from '@/features/player/use-play-actions';
import { ApiError } from '@/lib/api';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value';
import { copyLink } from '@/lib/share';
import { useReport } from '@/features/reports/report-store';
import { toast } from '@/lib/toast';
import { DeletePlaylistDialog, EditDetailsDialog } from './PlaylistDialogs';

const EYEBROW: Record<PlaylistDetail['kind'], string> = {
  USER: 'Playlist',
  EDITORIAL: 'Playlist',
  CHART: 'Chart',
  MIX: 'Made for you',
};

export default function PlaylistPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const key = catalogKeys.playlist(id);
  const { playList } = usePlayActions();
  const { user } = useSession();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [finding, setFinding] = useState(false);
  const {
    data: pl,
    isPending,
    error,
    refetch,
  } = useQuery({ queryKey: key, queryFn: () => catalogApi.playlist(id) });

  const patch = (fn: (p: PlaylistDetail) => PlaylistDetail) =>
    qc.setQueryData<PlaylistDetail>(key, (old) => (old ? fn(old) : old));
  const afterEdit = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: libraryKeys.summary });
  };
  const fail = (e: unknown) => {
    toast.error(e instanceof ApiError ? e.message : 'Couldn’t update the playlist.');
    afterEdit();
  };

  const reorder = useMutation({
    mutationFn: ({ itemId, to }: { itemId: string; to: number }) =>
      libraryApi.reorder(id, itemId, to),
    onMutate: ({ itemId, to }) =>
      patch((p) => {
        const items = [...p.items];
        const from = items.findIndex((i) => i.itemId === itemId);
        const [moved] = items.splice(from, 1);
        items.splice(to, 0, moved!);
        return { ...p, items };
      }),
    onError: fail,
  });
  const removeItem = useMutation({
    mutationFn: (itemId: string) => libraryApi.removeItems(id, [itemId]),
    onMutate: (itemId) =>
      patch((p) => ({
        ...p,
        items: p.items.filter((i) => i.itemId !== itemId),
        trackCount: p.trackCount - 1,
      })),
    onSuccess: () => {
      toast.success('Removed from playlist');
      afterEdit();
    },
    onError: fail,
  });
  const update = useMutation({
    mutationFn: (body: { isPublic?: boolean; isCollaborative?: boolean }) =>
      libraryApi.updatePlaylist(id, body),
    onSuccess: (p) => {
      patch((old) => ({ ...old, ...p, isCollaborative: old.isCollaborative }));
      afterEdit();
    },
    onError: fail,
  });

  if (isPending) return <PageLoading />;
  if (error || !pl) return <PageError error={error} onRetry={() => void refetch()} />;

  const tracks = pl.items.map((i) => i.track);
  const context = { type: 'playlist' as const, id: pl.id };
  const owner = pl.owner;
  const isOwner = pl.kind === 'USER' && !!owner && user?.id === owner.id;
  const minutes = Math.round(pl.totalDurationMs / 60_000);
  const move = (from: number, to: number) => {
    const item = pl.items[from];
    if (item && to >= 0 && to < pl.items.length) reorder.mutate({ itemId: item.itemId, to });
  };

  const menu: MenuAction[] = [
    ...(isOwner
      ? ([
          { id: 'edit', label: 'Edit details', icon: Pencil, onSelect: () => setEditing(true) },
          pl.isPublic
            ? {
                id: 'private',
                label: 'Make private',
                icon: Lock,
                onSelect: () => update.mutate({ isPublic: false }),
              }
            : {
                id: 'public',
                label: 'Make public',
                icon: Globe,
                onSelect: () => update.mutate({ isPublic: true }),
              },
          {
            id: 'collab',
            label: pl.isCollaborative ? 'Stop collaborating' : 'Invite collaborators',
            icon: Users,
            onSelect: () => {
              update.mutate({ isCollaborative: !pl.isCollaborative });
              patch((p) => ({ ...p, isCollaborative: !p.isCollaborative }));
              if (!pl.isCollaborative) void copyLink(`/playlist/${pl.id}`, pl.title);
            },
          },
          {
            id: 'delete',
            label: 'Delete',
            icon: Trash2,
            destructive: true,
            onSelect: () => setDeleting(true),
          },
          { kind: 'separator', id: 'sep-owner' },
        ] satisfies MenuAction[])
      : []),
    {
      id: 'queue',
      label: 'Add to queue',
      icon: ListEnd,
      disabled: tracks.length === 0,
      onSelect: () => {
        usePlayer.getState().addToQueue(tracks.filter((t) => t.streamKind !== 'NONE'));
        toast.success('Added to queue');
      },
    },
    {
      id: 'share',
      label: 'Copy link to playlist',
      icon: Link2,
      onSelect: () => void copyLink(`/playlist/${pl.id}`, pl.title),
    },
    ...(isOwner || pl.kind !== 'USER'
      ? []
      : [
          {
            id: 'report',
            label: 'Report playlist',
            icon: Flag,
            onSelect: () =>
              useReport.getState().openReport({ type: 'PLAYLIST', id: pl.id, label: pl.title }),
          },
        ]),
  ];

  const eyebrow =
    pl.kind === 'USER'
      ? `${pl.isPublic ? 'Public' : 'Private'}${pl.isCollaborative ? ' collaborative' : ''} playlist`
      : EYEBROW[pl.kind];
  return (
    <div className="pb-10">
      <PageHero
        eyebrow={eyebrow}
        title={pl.title}
        imageUrl={pl.imageUrl}
        imageBlurhash={pl.imageBlurhash}
        fallbackIcon={ListMusic}
        color={pl.genre?.color}
        description={pl.description}
        meta={
          <>
            <span className="font-semibold">
              {owner ? (
                <Link to={`/user/${owner.username}`} className="hover:underline">
                  {owner.displayName}
                </Link>
              ) : (
                'Sonara'
              )}
            </span>
            {pl.followerCount > 0 && (
              <span className="text-muted">• {pl.followerCount.toLocaleString()} saves</span>
            )}
            <span className="text-muted">
              • {pl.items.length} {pl.items.length === 1 ? 'song' : 'songs'}
              {pl.items.length > 0 &&
                `, ${minutes >= 1 ? `about ${minutes} min` : formatDuration(pl.totalDurationMs)}`}
            </span>
          </>
        }
      />
      <ActionBar>
        <CollectionPlayButton
          context={context}
          label={pl.title}
          disabled={tracks.length === 0}
          onPlay={() => playList(tracks, 0, context)}
        />
        {!isOwner && pl.kind !== 'MIX' && <SaveButton kind="playlist" id={pl.id} name={pl.title} />}
        <ActionMenuButton label={`More options for ${pl.title}`} size="lg" items={menu} />
      </ActionBar>

      <div className="px-2 sm:px-4">
        {tracks.length === 0 ? (
          <p className="px-2 py-6 text-muted">
            {pl.editable
              ? 'This playlist is empty. Find something to add below.'
              : 'No songs here yet.'}
          </p>
        ) : (
          <TrackList
            tracks={tracks}
            label={`${pl.title} tracks`}
            context={context}
            rowKey={(_t, i) => pl.items[i]?.itemId ?? String(i)}
            onMove={pl.editable && tracks.length <= VIRTUALIZE_AFTER ? move : undefined}
            trailing={
              pl.editable
                ? (t, i) => (
                    <span className="hidden items-center sm:flex">
                      <IconButton
                        label={`Move ${t.title} up`}
                        icon={<ArrowUp />}
                        size="xs"
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                      />
                      <IconButton
                        label={`Move ${t.title} down`}
                        icon={<ArrowDown />}
                        size="xs"
                        disabled={i === tracks.length - 1}
                        onClick={() => move(i, i + 1)}
                      />
                    </span>
                  )
                : undefined
            }
            extraMenu={
              pl.editable
                ? (t, i) => [
                    ...(i > 0
                      ? [
                          {
                            id: 'up',
                            label: 'Move up',
                            icon: ArrowUp,
                            onSelect: () => move(i, i - 1),
                          },
                        ]
                      : []),
                    ...(i < tracks.length - 1
                      ? [
                          {
                            id: 'down',
                            label: 'Move down',
                            icon: ArrowDown,
                            onSelect: () => move(i, i + 1),
                          },
                        ]
                      : []),
                    {
                      id: 'remove',
                      label: 'Remove from this playlist',
                      icon: Trash2,
                      onSelect: () => removeItem.mutate(pl.items[i]!.itemId),
                    },
                  ]
                : undefined
            }
          />
        )}
      </div>

      {pl.editable && (
        <section aria-labelledby="find-songs" className="mt-10 px-4 sm:px-6">
          {finding || tracks.length === 0 ? (
            <FindSongs
              playlist={pl}
              onClose={tracks.length ? () => setFinding(false) : undefined}
              onAdded={afterEdit}
            />
          ) : (
            <button
              type="button"
              onClick={() => setFinding(true)}
              className="min-h-11 text-sm font-bold text-muted hover:text-foreground"
            >
              Find more
            </button>
          )}
        </section>
      )}
      {isOwner && (
        <>
          <EditDetailsDialog playlist={pl} open={editing} onOpenChange={setEditing} />
          <DeletePlaylistDialog playlist={pl} open={deleting} onOpenChange={setDeleting} />
        </>
      )}
    </div>
  );
}

function FindSongs({
  playlist,
  onClose,
  onAdded,
}: {
  playlist: PlaylistDetail;
  onClose?: () => void;
  onAdded: () => void;
}) {
  const [q, setQ] = useState('');
  const term = useDebouncedValue(q.trim(), 250);
  const { data, isFetching } = useQuery({
    queryKey: ['playlist-find', term],
    queryFn: ({ signal }) => catalogApi.search(term, 'track', signal),
    enabled: term.length > 0,
    staleTime: 60_000,
  });
  const add = useMutation({
    mutationFn: (t: TrackSummary) => libraryApi.addTracks(playlist.id, { trackIds: [t.id] }),
    onSuccess: (_r, t) => {
      toast.success(`Added “${t.title}”`);
      onAdded();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Couldn’t add that song.'),
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 id="find-songs" className="font-display text-xl font-bold">
          Let’s find something for your playlist
        </h2>
        {onClose && (
          <IconButton label="Close song search" icon={<X />} size="sm" onClick={onClose} />
        )}
      </div>
      <label className="relative block max-w-md">
        <span className="sr-only">Search for songs to add</span>
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search for songs"
          className="h-12 w-full rounded-lg bg-elevated pl-11 pr-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </label>
      {term && (
        <ul aria-label="Songs to add" aria-busy={isFetching} className="flex flex-col">
          {data?.tracks.slice(0, 10).map((t) => (
            <li
              key={t.id}
              className="flex min-h-14 items-center gap-3 rounded-lg px-2 hover:bg-foreground/[0.06]"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{t.title}</p>
                <p className="truncate text-sm text-muted">
                  {t.artists.map((a) => a.name).join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => add.mutate(t)}
                aria-label={`Add ${t.title} to ${playlist.title}`}
                className="min-h-11 rounded-full border border-foreground/30 px-4 text-sm font-bold hover:border-foreground"
              >
                Add
              </button>
            </li>
          ))}
          {data && data.tracks.length === 0 && (
            <li className="text-sm text-muted">No songs found for “{term}”.</li>
          )}
        </ul>
      )}
    </div>
  );
}
