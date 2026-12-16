import { cn } from '@/lib/cn';

/** Animated "now playing" bars. Freezes when paused or with reduced motion. */
export function Equalizer({
  playing = true,
  className,
}: {
  playing?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn('inline-flex h-3.5 items-end gap-[2px]', className)}>
      {[0, 0.25, 0.5].map((delay) => (
        <span
          key={delay}
          className={cn(
            'h-full w-[3px] origin-bottom rounded-sm bg-accent-text',
            playing ? 'animate-eq' : 'scale-y-[0.35]',
          )}
          style={{ animationDelay: `${delay}s` }}
        />
      ))}
    </span>
  );
}
