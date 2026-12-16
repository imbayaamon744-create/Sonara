import { Heart, Pause, Play, Shuffle } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { useIsSaved, useToggleSaved } from '@/features/library/hooks';
import type { SavedKind } from '@/features/library/api';
import { selectIsPlaying, usePlayer } from '@/features/player/player-store';
import { cn } from '@/lib/cn';

/** Big accent play/pause for a collection; pauses/resumes when it's already the active context. */
export function CollectionPlayButton({
  context,
  label,
  onPlay,
  disabled,
}: {
  context: { type: string; id: string | null };
  label: string;
  onPlay: () => void;
  disabled?: boolean;
}) {
  const isActive = usePlayer(
    (s) => s.context?.type === context.type && s.context.id === context.id,
  );
  const playing = usePlayer(selectIsPlaying) && isActive;
  return (
    <IconButton
      label={playing ? `Pause ${label}` : `Play ${label}`}
      icon={
        playing ? (
          <Pause className="fill-current" />
        ) : (
          <Play className="translate-x-px fill-current" />
        )
      }
      variant="accent"
      size="xl"
      disabled={disabled}
      onClick={() => (isActive ? usePlayer.getState().toggle() : onPlay())}
    />
  );
}

export function ShuffleButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const on = usePlayer((s) => s.shuffle);
  return (
    <IconButton
      label={on ? 'Shuffle on' : 'Shuffle off'}
      icon={<Shuffle />}
      size="lg"
      active={on}
      disabled={disabled}
      onClick={onClick}
    />
  );
}

const SAVE_LABEL: Record<SavedKind, [string, string]> = {
  track: ['Save to Liked Songs', 'Remove from Liked Songs'],
  album: ['Save to Your Library', 'Remove from Your Library'],
  playlist: ['Save to Your Library', 'Remove from Your Library'],
  artist: ['Follow', 'Unfollow'],
};

/** Heart toggle for albums / playlists (library save). */
export function SaveButton({ kind, id, name }: { kind: SavedKind; id: string; name: string }) {
  const saved = useIsSaved(kind, id);
  const toggle = useToggleSaved(kind);
  const label = `${SAVE_LABEL[kind][saved ? 1 : 0]}: ${name}`;
  return (
    <IconButton
      label={label}
      tooltip={SAVE_LABEL[kind][saved ? 1 : 0]}
      icon={<Heart className={cn(saved && 'fill-current')} />}
      size="lg"
      active={saved}
      indicator={false}
      onClick={() => toggle(id, saved)}
    />
  );
}

/** Outlined Follow / Following button for artists (and users). */
export function FollowButton({
  following,
  onToggle,
  name,
}: {
  following: boolean;
  onToggle: () => void;
  name: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={following}
      aria-label={`${following ? 'Unfollow' : 'Follow'} ${name}`}
      onClick={onToggle}
      className="min-h-11 rounded-full border border-foreground/40 px-5 text-sm font-bold transition-colors hover:border-foreground hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {following ? 'Following' : 'Follow'}
    </button>
  );
}
