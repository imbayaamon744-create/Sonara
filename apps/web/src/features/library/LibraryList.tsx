import type { LibraryFolder, LibraryPlaylist, LibraryResponse } from '@sonara/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Disc3,
  Folder,
  FolderInput,
  FolderPlus,
  Heart,
  LayoutGrid,
  List as ListIcon,
  ListMusic,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { ActionMenuButton, ContextMenuArea, type MenuAction } from '@/components/ui/menu';
import { TextField } from '@/components/ui/text-field';
import { TRACK_DRAG_TYPE } from '@/components/ui/track-row';
import { albumCard, artistCard, playlistCard } from '@/features/catalog/to-ui';
import { PlayableCard } from '@/features/player/PlayableCard';
import { ApiError } from '@/lib/api';
import { artworkSrcSet } from '@/lib/artwork-url';
import { cn } from '@/lib/cn';
import { toast } from '@/lib/toast';
import { libraryApi, libraryKeys } from './api';
import { useAddToPlaylist, useCreatePlaylist, useLibrary, useToggleSaved } from './hooks';

export type LibraryFilter = 'all' | 'playlists' | 'albums' | 'artists';
export type LibrarySort = 'recent' | 'alpha' | 'creator';

type Item =
  | { kind: 'liked'; key: string; title: string; subtitle: string; added: string; creator: string }
  | {
      kind: 'folder';
      key: string;
      title: string;
      subtitle: string;
      added: string;
      creator: string;
      folder: LibraryFolder;
    }
  | {
      kind: 'playlist';
      key: string;
      title: string;
      subtitle: string;
      added: string;
      creator: string;
      playlist: LibraryPlaylist;
    }
  | {
      kind: 'album';
      key: string;
      title: string;
      subtitle: string;
      added: string;
      creator: string;
      album: LibraryResponse['albums'][number];
    }
  | {
      kind: 'artist';
      key: string;
      title: string;
      subtitle: string;
      added: string;
      creator: string;
      artist: LibraryResponse['artists'][number];
    };

const SORTS: { id: LibrarySort; label: string }[] = [
  { id: 'recent', label: 'Recently added' },
  { id: 'alpha', label: 'Alphabetical' },
  { id: 'creator', label: 'Creator' },
];

function buildItems(lib: LibraryResponse, filter: LibraryFilter, folderId: string | null): Item[] {
  const items: Item[] = [];
  const inFolder = (p: LibraryPlaylist) => (p.folderId ?? null) === folderId;
  if (!folderId && (filter === 'all' || filter === 'playlists')) {
    items.push({
      kind: 'liked',
      key: 'liked',
      title: 'Liked Songs',
      subtitle: `Playlist • ${lib.likedCount} songs`,
      added: '9999',
      creator: '',
    });
    for (const f of lib.folders.filter((f) => !f.parentId)) {
      const n = lib.playlists.filter((p) => p.folderId === f.id).length;
      items.push({
        kind: 'folder',
        key: `folder:${f.id}`,
        title: f.name,
        subtitle: `Folder • ${n} playlists`,
        added: '9998',
        creator: '',
        folder: f,
      });
    }
  }
  if (folderId) {
    for (const f of lib.folders.filter((f) => f.parentId === folderId)) {
      items.push({
        kind: 'folder',
        key: `folder:${f.id}`,
        title: f.name,
        subtitle: 'Folder',
        added: '9998',
        creator: '',
        folder: f,
      });
    }
  }
  if (filter === 'all' || filter === 'playlists' || folderId) {
    for (const p of lib.playlists.filter(inFolder)) {
      const by = p.owner?.displayName ?? 'Sonara';
      items.push({
        kind: 'playlist',
        key: `playlist:${p.id}`,
        title: p.title,
        subtitle: `Playlist • ${by}`,
        added: p.addedAt,
        creator: by,
        playlist: p,
      });
    }
  }
  if (!folderId && (filter === 'all' || filter === 'albums')) {
    for (const a of lib.albums) {
      const by = a.artists.map((x) => x.name).join(', ');
      items.push({
        kind: 'album',
        key: `album:${a.id}`,
        title: a.title,
        subtitle: `Album • ${by}`,
        added: a.addedAt,
        creator: by,
        album: a,
      });
    }
  }
  if (!folderId && (filter === 'all' || filter === 'artists')) {
    for (const a of lib.artists) {
      items.push({
        kind: 'artist',
        key: `artist:${a.id}`,
        title: a.name,
        subtitle: 'Artist',
        added: a.addedAt,
        creator: a.name,
        artist: a,
      });
    }
  }
  return items;
}

function sortItems(items: Item[], sort: LibrarySort): Item[] {
  const pinned = items.filter((i) => i.kind === 'liked' || i.kind === 'folder');
  const rest = items.filter((i) => i.kind !== 'liked' && i.kind !== 'folder');
  const cmp: Record<LibrarySort, (a: Item, b: Item) => number> = {
    recent: (a, b) => b.added.localeCompare(a.added),
    alpha: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
    creator: (a, b) =>
      a.creator.localeCompare(b.creator, undefined, { sensitivity: 'base' }) ||
      a.title.localeCompare(b.title),
  };
  return [...pinned, ...rest.sort(cmp[sort])];
}

/** Your Library: filters, sort, text filter, folders, list/grid — shared by the sidebar and the page. */
export function LibraryList({ variant }: { variant: 'sidebar' | 'page' }) {
  const { data: lib, isPending } = useLibrary();
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sort, setSort] = useState<LibrarySort>('recent');
  const [text, setText] = useState('');
  const [searching, setSearching] = useState(false);
  const [view, setView] = useState<'list' | 'grid'>(variant === 'page' ? 'grid' : 'list');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<
    { mode: 'create' } | { mode: 'rename'; folder: LibraryFolder } | null
  >(null);
  const createPlaylist = useCreatePlaylist();
  const folder = lib?.folders.find((f) => f.id === folderId) ?? null;

  const items = useMemo(() => {
    if (!lib) return [];
    const all = sortItems(buildItems(lib, filter, folderId), sort);
    const q = text.trim().toLowerCase();
    return q ? all.filter((i) => `${i.title} ${i.subtitle}`.toLowerCase().includes(q)) : all;
  }, [lib, filter, folderId, sort, text]);

  const chips: { id: LibraryFilter; label: string }[] = [
    { id: 'playlists', label: 'Playlists' },
    { id: 'albums', label: 'Albums' },
    { id: 'artists', label: 'Artists' },
  ];
  const compact = variant === 'sidebar';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        {folder ? (
          <div className="flex min-w-0 items-center gap-1">
            <IconButton
              label="Back to Your Library"
              icon={<ArrowLeft />}
              size="sm"
              onClick={() => setFolderId(folder.parentId)}
            />
            <h2 className="truncate font-display text-lg font-bold">{folder.name}</h2>
          </div>
        ) : (
          <h2 className={cn('font-display font-bold', compact ? 'text-base' : 'sr-only')}>
            Your Library
          </h2>
        )}
        <div className="flex items-center gap-1">
          <ActionMenuButton
            label="Create playlist or folder"
            icon={<Plus />}
            variant="subtle"
            items={[
              {
                id: 'new-playlist',
                label: 'New playlist',
                icon: ListMusic,
                onSelect: () => createPlaylist.mutate({ folderId }),
              },
              {
                id: 'new-folder',
                label: 'New folder',
                icon: FolderPlus,
                onSelect: () => setFolderDialog({ mode: 'create' }),
              },
            ]}
          />
          {!compact && (
            <IconButton
              label={view === 'grid' ? 'Show as list' : 'Show as grid'}
              icon={view === 'grid' ? <ListIcon /> : <LayoutGrid />}
              size="sm"
              onClick={() => setView((v) => (v === 'grid' ? 'list' : 'grid'))}
            />
          )}
        </div>
      </div>

      {!folder && (
        <div role="group" aria-label="Filter library" className="flex flex-wrap gap-2">
          {filter !== 'all' && (
            <IconButton
              label="Clear filter"
              icon={<X />}
              size="sm"
              variant="subtle"
              onClick={() => setFilter('all')}
            />
          )}
          {chips
            .filter((c) => filter === 'all' || filter === c.id)
            .map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={filter === c.id}
                onClick={() => setFilter(filter === c.id ? 'all' : c.id)}
                className={cn(
                  'min-h-8 rounded-full px-3 text-sm font-semibold transition-colors touch:min-h-11',
                  filter === c.id
                    ? 'bg-foreground text-background'
                    : 'bg-foreground/[0.08] hover:bg-foreground/[0.14]',
                )}
              >
                {c.label}
              </button>
            ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        {searching ? (
          <label className="relative flex-1">
            <span className="sr-only">Search in Your Library</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted"
            />
            <input
              autoFocus
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && (setText(''), setSearching(false))}
              placeholder="Search in Your Library"
              className="h-9 w-full rounded-md bg-elevated pl-8 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent touch:h-11"
            />
          </label>
        ) : (
          <IconButton
            label="Search in Your Library"
            icon={<Search />}
            size="sm"
            onClick={() => setSearching(true)}
          />
        )}
        <ActionMenuButton
          label={`Sort by: ${SORTS.find((s) => s.id === sort)!.label}`}
          icon={
            <span className="text-xs font-semibold">{SORTS.find((s) => s.id === sort)!.label}</span>
          }
          className="w-auto px-2"
          items={SORTS.map((s) => ({
            id: s.id,
            label: s.label,
            checked: sort === s.id,
            onSelect: () => setSort(s.id),
          }))}
        />
      </div>

      {isPending ? (
        <p className="text-sm text-muted">Loading your library…</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-sm text-muted">
          {text
            ? `Nothing matches “${text}”.`
            : folder
              ? 'This folder is empty. Move playlists here from their menu.'
              : 'Nothing here yet.'}
        </p>
      ) : view === 'grid' && !compact ? (
        <ul
          aria-label="Your Library"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
        >
          {items.map((item) => (
            <li key={item.key}>
              <GridCard
                item={item}
                lib={lib!}
                onOpenFolder={setFolderId}
                onFolderAction={setFolderDialog}
              />
            </li>
          ))}
        </ul>
      ) : (
        <ul
          aria-label="Your Library"
          className={cn('-mx-2 flex flex-col', compact && 'min-h-0 flex-1 overflow-y-auto')}
        >
          {items.map((item) => (
            <li key={item.key}>
              <Row
                item={item}
                lib={lib!}
                onOpenFolder={setFolderId}
                onFolderAction={setFolderDialog}
              />
            </li>
          ))}
        </ul>
      )}
      <FolderDialog
        state={folderDialog}
        parentId={folderId}
        onClose={() => setFolderDialog(null)}
      />
    </div>
  );
}

interface ItemProps {
  item: Item;
  lib: LibraryResponse;
  onOpenFolder: (id: string) => void;
  onFolderAction: (s: { mode: 'rename'; folder: LibraryFolder }) => void;
}

function useItemMenu({ item, lib, onFolderAction }: ItemProps): MenuAction[] {
  const qc = useQueryClient();
  const toggleSaved = useToggleSaved(
    item.kind === 'album' ? 'album' : item.kind === 'artist' ? 'artist' : 'playlist',
  );
  const move = useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) =>
      libraryApi.updatePlaylist(id, { folderId }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: libraryKeys.summary }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Couldn’t move the playlist.'),
  });
  const delFolder = useMutation({
    mutationFn: (id: string) => libraryApi.deleteFolder(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: libraryKeys.summary }),
  });
  switch (item.kind) {
    case 'playlist':
      return item.playlist.owned
        ? [
            {
              kind: 'submenu',
              id: 'move',
              label: 'Move to folder',
              icon: FolderInput,
              items: [
                ...(item.playlist.folderId
                  ? [
                      {
                        id: 'top',
                        label: 'Remove from folder',
                        onSelect: () => move.mutate({ id: item.playlist.id, folderId: null }),
                      },
                    ]
                  : []),
                ...lib.folders
                  .filter((f) => f.id !== item.playlist.folderId)
                  .map((f) => ({
                    id: `f-${f.id}`,
                    label: f.name,
                    onSelect: () => move.mutate({ id: item.playlist.id, folderId: f.id }),
                  })),
                ...(lib.folders.length === 0
                  ? [{ kind: 'label' as const, id: 'none', label: 'No folders yet' }]
                  : []),
              ],
            },
          ]
        : [
            {
              id: 'remove',
              label: 'Remove from Your Library',
              icon: Trash2,
              onSelect: () => toggleSaved(item.playlist.id, true),
            },
          ];
    case 'album':
      return [
        {
          id: 'remove',
          label: 'Remove from Your Library',
          icon: Trash2,
          onSelect: () => toggleSaved(item.album.id, true),
        },
      ];
    case 'artist':
      return [
        {
          id: 'unfollow',
          label: 'Unfollow',
          icon: Trash2,
          onSelect: () => toggleSaved(item.artist.id, true),
        },
      ];
    case 'folder':
      return [
        {
          id: 'rename',
          label: 'Rename',
          icon: Pencil,
          onSelect: () => onFolderAction({ mode: 'rename', folder: item.folder }),
        },
        {
          id: 'delete',
          label: 'Delete folder',
          icon: Trash2,
          destructive: true,
          onSelect: () => delFolder.mutate(item.folder.id),
        },
      ];
    default:
      return [];
  }
}

const hrefOf = (item: Item): string | null =>
  item.kind === 'liked'
    ? '/collection/tracks'
    : item.kind === 'playlist'
      ? `/playlist/${item.playlist.id}`
      : item.kind === 'album'
        ? `/album/${item.album.id}`
        : item.kind === 'artist'
          ? `/artist/${item.artist.id}`
          : null;

const imageOf = (item: Item): string | null =>
  item.kind === 'playlist'
    ? item.playlist.imageUrl
    : item.kind === 'album'
      ? item.album.imageUrl
      : item.kind === 'artist'
        ? item.artist.imageUrl
        : null;

/** Accept tracks dragged from any track list onto your own playlists. */
function useDropTarget(item: Item) {
  const add = useAddToPlaylist();
  const [over, setOver] = useState(false);
  if (item.kind !== 'playlist' || !item.playlist.owned) return { over: false, handlers: {} };
  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(TRACK_DRAG_TYPE);
  return {
    over,
    handlers: {
      onDragOver: (e: DragEvent) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        if (!accepts(e)) return;
        e.preventDefault();
        try {
          const trackIds = JSON.parse(e.dataTransfer.getData(TRACK_DRAG_TYPE)) as string[];
          if (trackIds.length) add.mutate({ playlist: item.playlist, trackIds });
        } catch {
          /* ignore malformed drops */
        }
      },
    },
  };
}

function Row(props: ItemProps) {
  const { item, onOpenFolder } = props;
  const menu = useItemMenu(props);
  const drop = useDropTarget(item);
  const navigate = useNavigate();
  const href = hrefOf(item);
  const icon =
    item.kind === 'liked' ? (
      <span
        aria-hidden
        className="flex size-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-indigo-600 to-teal-300 text-white"
      >
        <Heart className="size-5 fill-current" />
      </span>
    ) : item.kind === 'folder' ? (
      <span
        aria-hidden
        className="flex size-12 shrink-0 items-center justify-center rounded-md bg-elevated text-muted"
      >
        <Folder className="size-5" />
      </span>
    ) : (
      <Artwork
        src={imageOf(item)}
        srcSet={artworkSrcSet(imageOf(item))}
        sizes="48px"
        alt=""
        shape={item.kind === 'artist' ? 'round' : 'rounded'}
        fallbackIcon={item.kind === 'artist' ? User : item.kind === 'album' ? Disc3 : ListMusic}
        className={cn('size-12 shrink-0 shadow-none', item.kind !== 'artist' && '!rounded-md')}
      />
    );
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{item.title}</span>
        <span className="block truncate text-sm text-muted">{item.subtitle}</span>
      </span>
    </>
  );
  const cls = cn(
    'flex min-h-14 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
    drop.over && 'bg-accent/20 ring-2 ring-accent',
  );
  return (
    <ContextMenuArea items={menu}>
      <div
        className="group flex items-center rounded-lg hover:bg-foreground/[0.06]"
        {...drop.handlers}
      >
        {href ? (
          <Link
            to={href}
            className={cls}
            aria-label={drop.over ? `Drop to add to ${item.title}` : undefined}
          >
            {body}
          </Link>
        ) : (
          <button
            type="button"
            className={cls}
            onClick={() => item.kind === 'folder' && onOpenFolder(item.folder.id)}
            onDoubleClick={() => href && navigate(href)}
          >
            {body}
          </button>
        )}
        {menu.length > 0 && (
          <ActionMenuButton
            label={`More options for ${item.title}`}
            items={menu}
            className="can-hover:opacity-0 can-hover:group-hover:opacity-100 focus-visible:opacity-100 can-hover:group-focus-within:opacity-100 data-[state=open]:opacity-100"
          />
        )}
      </div>
    </ContextMenuArea>
  );
}

function GridCard(props: ItemProps) {
  const { item, onOpenFolder } = props;
  const menu = useItemMenu(props);
  const drop = useDropTarget(item);
  switch (item.kind) {
    case 'liked':
      return (
        <Link
          to="/collection/tracks"
          className="flex aspect-square flex-col justify-end rounded-xl bg-gradient-to-br from-indigo-600 to-teal-300 p-4 text-white shadow-soft"
        >
          <span className="font-display text-xl font-bold">Liked Songs</span>
          <span className="text-sm">{item.subtitle.replace('Playlist • ', '')}</span>
        </Link>
      );
    case 'folder':
      return (
        <button
          type="button"
          onClick={() => onOpenFolder(item.folder.id)}
          className="flex w-full flex-col gap-2 rounded-xl p-3 text-left hover:bg-foreground/[0.06]"
        >
          <span
            aria-hidden
            className="flex aspect-square w-full items-center justify-center rounded-xl bg-elevated text-muted"
          >
            <Folder className="size-12" />
          </span>
          <span className="truncate font-semibold">{item.title}</span>
          <span className="truncate text-sm text-muted">{item.subtitle}</span>
        </button>
      );
    case 'playlist':
      return (
        <div {...drop.handlers} className={cn('rounded-xl', drop.over && 'ring-2 ring-accent')}>
          <PlayableCard
            {...playlistCard(item.playlist)}
            menuItems={menu}
            play={{ type: 'playlist', id: item.playlist.id }}
          />
        </div>
      );
    case 'album':
      return (
        <PlayableCard
          {...albumCard(item.album)}
          menuItems={menu}
          play={{ type: 'album', id: item.album.id }}
        />
      );
    case 'artist':
      return (
        <PlayableCard
          {...artistCard(item.artist)}
          menuItems={menu}
          play={{ type: 'artist', id: item.artist.id }}
        />
      );
  }
}

function FolderDialog({
  state,
  parentId,
  onClose,
}: {
  state: { mode: 'create' } | { mode: 'rename'; folder: LibraryFolder } | null;
  parentId: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [lastState, setLastState] = useState(state);
  // Reset the field whenever the dialog opens for a different folder.
  if (state !== lastState) {
    setLastState(state);
    setName(state?.mode === 'rename' ? state.folder.name : 'New folder');
    setError(undefined);
  }
  const save = useMutation({
    mutationFn: () =>
      state?.mode === 'rename'
        ? libraryApi.updateFolder(state.folder.id, { name: name.trim() })
        : libraryApi.createFolder({ name: name.trim(), parentId }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: libraryKeys.summary });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Couldn’t save the folder.'),
  });
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            {state?.mode === 'rename' ? 'Rename folder' : 'New folder'}
          </DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError('Give the folder a name');
            if (name.trim().length > 60) return setError('Keep it under 60 characters');
            save.mutate();
          }}
          className="flex flex-col gap-4"
        >
          <TextField
            label="Folder name"
            value={name}
            error={error}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {state?.mode === 'rename' ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
