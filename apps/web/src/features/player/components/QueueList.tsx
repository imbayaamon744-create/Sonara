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
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { TrackRow } from '@/components/ui/track-row';
import { toRow } from '@/features/catalog/to-ui';
import { cn } from '@/lib/cn';
import { selectIsPlaying, usePlayer } from '../player-store';
import type { QueueItem } from '../queue-model';
import { useTrackMenu } from '../use-track-menu';

/** "Now playing" + reorderable "Next up" list. Drag (mouse/touch/keyboard) or use Move up/down. */
export function QueueList({ compact = false }: { compact?: boolean }) {
  const items = usePlayer((s) => s.items);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer(selectIsPlaying);
  const { move, remove, jumpTo, pause, clearUpcoming } = usePlayer.getState();
  const menuFor = useTrackMenu();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Touch: press-and-hold so normal scrolling still works.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const current = items[index];
  const upcoming = items.slice(index + 1);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.uid === active.id);
    const to = items.findIndex((i) => i.uid === over.id);
    if (from > index && to > index) move(from, to);
  };

  if (!current) {
    return (
      <p className="py-8 text-sm text-muted">Your queue is empty. Play something to get started.</p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="queue-now">
        <h2 id="queue-now" className="mb-2 font-display text-base font-bold">
          Now playing
        </h2>
        <TrackRow
          track={toRow(current.track)}
          isActive
          isPlaying={playing}
          showAlbum={!compact}
          onPlay={() => jumpTo(index)}
          onPause={pause}
          menuItems={menuFor(current.track, { queueUid: current.uid })}
        />
      </section>
      <section aria-labelledby="queue-next">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="queue-next" className="font-display text-base font-bold">
            Next up
          </h2>
          {upcoming.length > 0 && (
            <button
              type="button"
              onClick={clearUpcoming}
              className="min-h-11 rounded-full px-3 text-sm font-semibold text-muted hover:text-foreground"
            >
              Clear queue
            </button>
          )}
        </div>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted">Nothing queued after this track.</p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis]}
            onDragEnd={onDragEnd}
            accessibility={{
              screenReaderInstructions: {
                draggable:
                  'To reorder, press Space or Enter on the drag handle, use the arrow keys to move, then press Space or Enter again to drop. Press Escape to cancel.',
              },
            }}
          >
            <SortableContext
              items={upcoming.map((i) => i.uid)}
              strategy={verticalListSortingStrategy}
            >
              <ol aria-label="Next up" className="flex flex-col">
                {upcoming.map((item, i) => (
                  <SortableRow
                    key={item.uid}
                    item={item}
                    position={index + 1 + i}
                    isFirst={i === 0}
                    isLast={i === upcoming.length - 1}
                    compact={compact}
                    onPlay={() => jumpTo(index + 1 + i)}
                    onMove={(to) => move(index + 1 + i, to)}
                    onRemove={() => remove(item.uid)}
                    menuItems={menuFor(item.track, { queueUid: item.uid })}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </section>
    </div>
  );
}

interface SortableRowProps {
  item: QueueItem;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  compact: boolean;
  onPlay: () => void;
  onMove: (to: number) => void;
  onRemove: () => void;
  menuItems: ReturnType<ReturnType<typeof useTrackMenu>>;
}

function SortableRow({
  item,
  position,
  isFirst,
  isLast,
  compact,
  onPlay,
  onMove,
  onRemove,
  menuItems,
}: SortableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.uid });
  const title = item.track.title;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'relative flex items-center gap-1',
        isDragging && 'z-10 rounded-lg bg-elevated shadow-lift',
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
      <TrackRow
        className="min-w-0 flex-1"
        track={toRow(item.track)}
        showAlbum={!compact}
        showArtwork={!compact}
        onPlay={onPlay}
        menuItems={menuItems}
        trailing={
          <span className="flex items-center">
            <IconButton
              label={`Move ${title} up`}
              icon={<ArrowUp />}
              size="xs"
              disabled={isFirst}
              onClick={() => onMove(position - 1)}
            />
            <IconButton
              label={`Move ${title} down`}
              icon={<ArrowDown />}
              size="xs"
              disabled={isLast}
              onClick={() => onMove(position + 1)}
            />
            <IconButton
              label={`Remove ${title} from queue`}
              icon={<X />}
              size="xs"
              onClick={onRemove}
            />
          </span>
        }
      />
    </li>
  );
}
