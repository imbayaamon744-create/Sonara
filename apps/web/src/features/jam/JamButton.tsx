import { Radio } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { cn } from '@/lib/cn';
import { useJam } from './jam-client';

/** Opens the Jam dialog; shows how many are listening while a Jam is on. */
export function JamButton({ size = 'sm', className }: { size?: 'sm' | 'md'; className?: string }) {
  const jam = useJam((s) => s.jam);
  const setOpen = useJam((s) => s.setDialogOpen);
  if (jam) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Jam with ${jam.members.length} listening. Open Jam`}
        className={cn(
          'flex min-h-9 items-center gap-1.5 rounded-full bg-accent-gradient px-3 text-xs font-bold text-accent-foreground touch:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <Radio aria-hidden className="size-4" /> Jam • {jam.members.length}
      </button>
    );
  }
  return (
    <IconButton
      label="Start or join a Jam"
      icon={<Radio />}
      size={size}
      className={className}
      onClick={() => setOpen(true)}
    />
  );
}
