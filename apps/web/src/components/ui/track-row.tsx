import { Heart, Pause, Play } from 'lucide-react';
import { useRef, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDuration } from '@sonara/shared';
import { cn } from '@/lib/cn';
import { Artwork } from './artwork';
import { ExplicitBadge, PreviewBadge } from './badge';
import { Equalizer } from './equalizer';
import { IconButton } from './icon-button';
import { ActionMenuButton, ContextMenuArea, type MenuAction } from './menu';
import { albumHref, artistHref } from '@/lib/episode-track';

export interface TrackRowData {
  id: string;
  title: string;
  artists: { id: string; name: string }[];
  album?: { id: string; title: string } | null;
  durationMs: number;
  artworkUrl?: string | null;
  explicit?: boolean;
  isPreview?: boolean;
}

export interface TrackRowProps {
  track: TrackRowData;
  /** 1-based position shown in the index column. */
  index?: number;
  isActive?: boolean;
  isPlaying?: boolean;
  isLiked?: boolean;
  onPlay?: (track: TrackRowData) => void;
  onPause?: () => void;
  onToggleLike?: (track: TrackRowData) => void;
  menuItems?: MenuAction[];
  showArtwork?: boolean;
  showAlbum?: boolean;
  /** Extra controls before the duration (e.g. queue Move up / Move down buttons). */
  trailing?: ReactNode;
  /** Drag payload (mouse only): lets the row be dropped on a playlist in the sidebar. */
  dragData?: { trackIds: string[]; label: string };
  className?: string;
}

/** MIME type for tracks dragged onto playlists (HTML5 drag and drop, mouse only). */
export const TRACK_DRAG_TYPE = 'application/x-sonara-tracks';

const finePointer = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: fine)').matches;

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('a,button,input,[role="menuitem"]');

export function TrackRow({
  track,
  index,
  isActive,
  isPlaying,
  isLiked,
  onPlay,
  onPause,
  onToggleLike,
  menuItems = [],
  showArtwork = true,
  showAlbum = true,
  trailing,
  dragData,
  className,
}: TrackRowProps) {
  const playingHere = !!isActive && !!isPlaying;
  const toggle = () => (playingHere ? onPause?.() : onPlay?.(track));

  // Mouse: double-click to play (single click is safe for selecting/text). Touch: tap to play.
  // Trust how the press started: WebKit reports taps' click events as pointerType "mouse".
  const lastPointer = useRef<string>('mouse');
  const onClick = (e: MouseEvent) => {
    const pointerType =
      lastPointer.current === 'touch'
        ? 'touch'
        : (e.nativeEvent as Partial<PointerEvent>).pointerType || lastPointer.current;
    if (pointerType === 'touch' && !isInteractive(e.target)) toggle();
  };
  const onDoubleClick = (e: MouseEvent) => {
    if (!isInteractive(e.target)) toggle();
  };

  const artistNames = track.artists.map((a) => a.name).join(', ');

  return (
    <ContextMenuArea items={menuItems}>
      <div
        aria-current={isActive ? 'true' : undefined}
        draggable={!!dragData && finePointer()}
        onDragStart={(e) => {
          if (!dragData) return;
          e.dataTransfer.effectAllowed = 'copy';
          e.dataTransfer.setData(TRACK_DRAG_TYPE, JSON.stringify(dragData.trackIds));
          e.dataTransfer.setData('text/plain', dragData.label);
        }}
        onPointerDown={(e) => (lastPointer.current = e.pointerType)}
        onTouchStart={() => (lastPointer.current = 'touch')}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        className={cn(
          'group relative grid min-h-14 select-none items-center gap-x-4 rounded-lg px-2 py-1.5 sm:px-4',
          'grid-cols-[minmax(0,1fr)_auto]',
          showAlbum
            ? 'sm:grid-cols-[2rem_minmax(0,1fr)_auto] lg:grid-cols-[2rem_minmax(0,4fr)_minmax(0,3fr)_auto]'
            : 'sm:grid-cols-[2rem_minmax(0,1fr)_auto]',
          'can-hover:hover:bg-foreground/[0.06] focus-within:bg-foreground/[0.06]',
          isActive && 'bg-foreground/[0.04]',
          className,
        )}
      >
        {/* Index / play cell — screen-reader-only on phones (the row itself is tappable). */}
        <div className="sr-only sm:not-sr-only sm:relative sm:flex sm:h-8 sm:items-center sm:justify-center">
          <span
            aria-hidden
            className={cn(
              'text-sm tabular-nums text-muted can-hover:group-hover:invisible group-focus-within:invisible',
              isActive && 'text-accent-text',
            )}
          >
            {playingHere ? <Equalizer /> : (index ?? '')}
          </span>
          <IconButton
            label={`${playingHere ? 'Pause' : 'Play'} ${track.title} by ${artistNames}`}
            icon={playingHere ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            size="sm"
            tooltip={false}
            onClick={toggle}
            className="!absolute inset-0 m-auto text-foreground opacity-0 focus-visible:opacity-100 can-hover:group-hover:opacity-100 group-focus-within:opacity-100"
          />
        </div>

        {/* Title + artists */}
        <div className="flex min-w-0 items-center gap-3">
          {showArtwork && (
            <Artwork
              src={track.artworkUrl}
              alt=""
              shape="rounded"
              sizes="40px"
              className="size-10 shrink-0 rounded-md shadow-none"
            />
          )}
          <div className="flex min-w-0 flex-col">
            <span
              className={cn(
                'truncate font-medium',
                isActive ? 'text-accent-text' : 'text-foreground',
              )}
            >
              {track.title}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted">
              {track.explicit && <ExplicitBadge />}
              {track.isPreview && <PreviewBadge />}
              <span className="truncate">
                {track.artists.map((a, i) => (
                  <span key={a.id}>
                    {i > 0 && ', '}
                    <Link
                      to={artistHref(track, a.id)}
                      className="can-hover:hover:text-foreground can-hover:hover:underline"
                    >
                      {a.name}
                    </Link>
                  </span>
                ))}
              </span>
            </span>
          </div>
        </div>

        {/* Album (wide screens only) */}
        {showAlbum && (
          <div className="hidden min-w-0 text-sm text-muted lg:block">
            {track.album && (
              <Link
                to={albumHref(track) ?? '#'}
                className="truncate can-hover:hover:text-foreground can-hover:hover:underline"
              >
                {track.album.title}
              </Link>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-1 sm:gap-3">
          {trailing}
          {onToggleLike && (
            <IconButton
              label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              icon={<Heart fill={isLiked ? 'currentColor' : 'none'} />}
              active={isLiked}
              indicator={false}
              size="sm"
              onClick={() => onToggleLike(track)}
              className={cn(
                'hidden sm:inline-flex',
                !isLiked &&
                  'can-hover:opacity-0 can-hover:group-hover:opacity-100 focus-visible:opacity-100 can-hover:group-focus-within:opacity-100',
              )}
            />
          )}
          <span className="hidden w-12 text-right text-sm tabular-nums text-muted sm:inline">
            {formatDuration(track.durationMs)}
          </span>
          {menuItems.length > 0 && (
            <ActionMenuButton
              items={menuItems}
              label={`More options for ${track.title}`}
              className="can-hover:opacity-0 can-hover:group-hover:opacity-100 focus-visible:opacity-100 can-hover:group-focus-within:opacity-100 data-[state=open]:opacity-100"
            />
          )}
        </div>
      </div>
    </ContextMenuArea>
  );
}
