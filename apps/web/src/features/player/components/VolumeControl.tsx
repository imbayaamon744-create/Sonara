import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/cn';
import { usePlayer } from '../player-store';

export function VolumeControl({ className }: { className?: string }) {
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const { setVolume, toggleMute } = usePlayer.getState();
  const effective = muted ? 0 : volume;
  const Icon = effective === 0 ? VolumeX : effective < 0.5 ? Volume1 : Volume2;
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <IconButton
        label={muted ? 'Unmute' : 'Mute'}
        tooltip={muted ? 'Unmute (M)' : 'Mute (M)'}
        icon={<Icon />}
        size="sm"
        onClick={toggleMute}
      />
      <Slider
        label="Volume"
        value={Math.round(effective * 100)}
        max={100}
        step={1}
        getValueText={(v) => `${v}%`}
        onValueChange={(v) => setVolume(v / 100)}
        className="w-24"
      />
    </div>
  );
}
