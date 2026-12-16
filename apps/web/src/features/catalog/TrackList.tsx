import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { PlayContext, TrackSummary } from '@sonara/shared';
import { GripVertical } from 'lucide-react';
import { forwardRef, useMemo, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { TrackRow } from '@/components/ui/track-row';
import type { MenuAction } from '@/components/ui/menu';
import { useSavedSet, useToggleSaved } from '@/features/library/hooks';
import { selectCurrent, selectIsPlaying, usePlayer } from '@/features/player/player-store';
import { usePlayActions } from '@/features/player/use-play-actions';
import { useTrackMenu } from '@/features/player/use-track-menu';
import { cn } from '@/lib/cn';
import { toRow } from './to-ui';

/** Above this many rows the list is virtualised (only visible rows are rendered). */
export const VIRTUALIZE_AFTER = 100;

export interface TrackListProps {
  tracks: TrackSummary[];
  /** Accessible name for the list (e.g. "Songs", "Popular tracks"). */
  label: string;
  /** Where these tracks come from (album, playlist…) — shown as the active context while playing. */
  context?: PlayContext | null;
  showAlbum?: boolean;
  showArtwork?: boolean;
  /** Show like buttons and "Save to Liked Songs" (default true). */
  showLikes?: boolean;
  /** Override what happens on play (default: play this list from the chosen track). */
  onPlay?: (index: number) => void;
  /** Extra menu items per track, added to the standard actions. */
  extraMenu?: (track: TrackSummary, index: number) => MenuAction[];
  /** Extra controls per row (e.g. Move up / Move down when editing a playlist). */
  trailing?: (track: TrackSummary, index: number) => ReactNode;
  /** Stable key per row (defaults to id + index). */
  rowKey?: (track: TrackSummary, index: number) => string;
  /** Called when the list nears its end (infinite loading). */
  onEndReached?: () => void;
  /** Drag-to-reorder (mouse, touch and keyboard). Disabled for virtualised lists — use Move up/down. */
  onMove?: (from: number, to: number) => void;
  className?: string;
}

interface VContext {
  label: string;
}
const VList = forwardRef<
  HTMLOListElement,
  HTMLAttributes<HTMLOListElement> & { context?: VContext }
>(({ context, ...props }, ref) => <ol {...props} aria-label={context?.label} ref={ref} />);
VList.displayName = 'VirtualTrackList';
const VItem = ({
  item: _item,
  context: _context,
  ...props
}: HTMLAttributes<HTMLLIElement> & { item?: unknown; context?: VContext }) => <li {...props} />;

/** A list of track rows wired to the player and library. Long lists are virtualised. */
export function TrackList({
  tracks,
  label,
  context = null,
  showAlbum = true,
  showArtwork = true,
  showLikes = true,
  onPlay,
  extraMenu,
  trailing,
  rowKey,
  onEndReached,
  onMove,
  className,
}: TrackListProps) {
  const currentId = usePlayer((s) => selectCurrent(s)?.id ?? null);
  const isPlaying = usePlayer(selectIsPlaying);
  const sameContext = usePlayer(
    (s) => !context || (s.context?.type === context.type && s.context.id === context.id),
  );
  const pause = usePlayer((s) => s.pause);
  const resume = usePlayer((s) => s.play);
  const { playList } = usePlayActions();
  const menuFor = useTrackMenu();
  const ids = useMemo(() => (showLikes ? tracks.map((t) => t.id) : []), [tracks, showLikes]);
  const liked = useSavedSet('track', ids);
  const toggleLike = useToggleSaved('track');
  // The app's scroll container (lists live inside <main>, not the window).
  const [scrollParent] = useState(() =>
    typeof document === 'undefined' ? null : document.getElementById('main'),
  );

  const row = (t: TrackSummary, i: number) => {
    const active = currentId === t.id && sameContext;
    const isLiked = liked.has(t.id);
    return (
      <TrackRow
        track={toRow(t)}
        index={i + 1}
        showAlbum={showAlbum}
        showArtwork={showArtwork}
        isActive={active}
        isPlaying={isPlaying}
        isLiked={isLiked}
        onPlay={
          t.streamKind === 'NONE'
            ? undefined
            : () => {
                if (active) resume();
                else if (onPlay) onPlay(i);
                else playList(tracks, i, context);
              }
        }
        onPause={pause}
        onToggleLike={showLikes ? () => toggleLike(t.id, isLiked) : undefined}
        menuItems={menuFor(t, { extra: extraMenu?.(t, i), liked: showLikes ? isLiked : undefined })}
        trailing={trailing?.(t, i)}
        dragData={{ trackIds: [t.id], label: t.title }}
      />
    );
  };
  const keyOf = (t: TrackSummary, i: number) => rowKey?.(t, i) ?? `${t.id}:${i}`;

  if (tracks.length > VIRTUALIZE_AFTER && scrollParent && !onMove) {
    return (
      <Virtuoso
        customScrollParent={scrollParent}
        data={tracks}
        computeItemKey={(i, t) => keyOf(t, i)}
        endReached={onEndReached}
        increaseViewportBy={600}
        components={{ List: VList, Item: VItem }}
        context={{ label }}
        className={className}
        itemContent={(i, t) => row(t, i)}
      />
    );
  }

  if (onMove) {
    return (
      <SortableTracks
        label={label}
        className={className}
        keys={tracks.map((t, i) => keyOf(t, i))}
        titles={tracks.map((t) => t.title)}
        onMove={onMove}
        render={(i) => row(tracks[i]!, i)}
      />
    );
  }

  return (
    <ol aria-label={label} className={cn('flex flex-col', className)}>
      {tracks.map((t, i) => (
        <li key={keyOf(t, i)}>{row(t, i)}</li>
      ))}
    </ol>
  );
}

function SortableTracks({
  label,
  className,
  keys,
  titles,
  onMove,
  render,
}: {
  label: string;
  className?: string;
  keys: string[];
  titles: string[];
  onMove: (from: number, to: number) => void;
  render: (index: number) => ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return;
        onMove(keys.indexOf(String(active.id)), keys.indexOf(String(over.id)));
      }}
    >
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        <ol aria-label={label} className={cn('flex flex-col', className)}>
          {keys.map((k, i) => (
            <SortableLi key={k} id={k} title={titles[i]!}>
              {render(i)}
            </SortableLi>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableLi({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center',
        isDragging && 'relative z-10 rounded-lg bg-elevated shadow-lift',
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${title}`}
        className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-muted hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical aria-hidden className="size-4" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}
