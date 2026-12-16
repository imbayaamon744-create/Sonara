import {
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { cn } from '@/lib/cn';
import { selectIsPlaying, usePlayer } from '../player-store';

const REPEAT_LABEL = { OFF: 'Repeat off', ALL: 'Repeat all', ONE: 'Repeat one' } as const;

export function PlayPauseButton({
  size = 'md',
  variant = 'solid',
}: {
  size?: 'md' | 'lg' | 'xl';
  variant?: 'solid' | 'accent';
}) {
  const playing = usePlayer(selectIsPlaying);
  const status = usePlayer((s) => s.status);
  const hasTrack = usePlayer((s) => s.index !== -1);
  const toggle = usePlayer((s) => s.toggle);
  const spinner = status === 'loading' || status === 'buffering';
  return (
    <IconButton
      label={playing ? 'Pause' : 'Play'}
      tooltip={playing ? 'Pause (Space)' : 'Play (Space)'}
      icon={
        spinner ? (
          <Loader2 className="motion-safe:animate-spin" />
        ) : playing ? (
          <Pause className="fill-current" />
        ) : (
          <Play className="translate-x-px fill-current" />
        )
      }
      variant={variant}
      size={size}
      disabled={!hasTrack}
      onClick={toggle}
      aria-busy={spinner || undefined}
    />
  );
}

export function TransportControls({
  size = 'md',
  className,
}: {
  size?: 'md' | 'lg';
  className?: string;
}) {
  const hasTrack = usePlayer((s) => s.index !== -1);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const { toggleShuffle, cycleRepeat, next, previous } = usePlayer.getState();
  const small = size === 'md' ? 'sm' : 'md';
  return (
    <div className={cn('flex items-center justify-center gap-2 sm:gap-4', className)}>
      <IconButton
        label={shuffle ? 'Shuffle on' : 'Shuffle off'}
        tooltip="Shuffle (S)"
        icon={<Shuffle />}
        size={small}
        active={shuffle}
        onClick={toggleShuffle}
      />
      <IconButton
        label="Previous"
        tooltip="Previous (Shift + ←)"
        icon={<SkipBack className="fill-current" />}
        size={small}
        disabled={!hasTrack}
        onClick={previous}
      />
      <PlayPauseButton size={size === 'md' ? 'md' : 'xl'} />
      <IconButton
        label="Next"
        tooltip="Next (Shift + →)"
        icon={<SkipForward className="fill-current" />}
        size={small}
        disabled={!hasTrack}
        onClick={next}
      />
      <IconButton
        label={REPEAT_LABEL[repeat]}
        tooltip={`${REPEAT_LABEL[repeat]} (R)`}
        icon={repeat === 'ONE' ? <Repeat1 /> : <Repeat />}
        size={small}
        active={repeat !== 'OFF'}
        onClick={cycleRepeat}
      />
    </div>
  );
}
