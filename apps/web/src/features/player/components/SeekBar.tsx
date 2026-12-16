import { formatDuration } from '@sonara/shared';
import { useState } from 'react';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/cn';
import { usePlayer } from '../player-store';

/** Seek slider with elapsed / total times. Dragging previews the time; release seeks. */
export function SeekBar({ className, compact }: { className?: string; compact?: boolean }) {
  const position = usePlayer((s) => s.positionMs);
  const duration = usePlayer((s) => s.durationMs);
  const buffered = usePlayer((s) => s.bufferedMs);
  const hasTrack = usePlayer((s) => s.index !== -1);
  const seek = usePlayer((s) => s.seek);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? position;
  return (
    <div
      className={cn('flex w-full items-center gap-2 text-xs tabular-nums text-muted', className)}
    >
      {!compact && <span className="w-10 text-right">{formatDuration(shown)}</span>}
      <Slider
        label="Seek"
        value={shown}
        max={Math.max(duration, 1)}
        step={1000}
        buffered={buffered}
        disabled={!hasTrack}
        getValueText={(v) => `${formatDuration(v)} of ${formatDuration(duration)}`}
        onValueChange={setDrag}
        onValueCommit={(v) => {
          setDrag(null);
          seek(v);
        }}
      />
      {!compact && <span className="w-10">{formatDuration(duration)}</span>}
    </div>
  );
}
