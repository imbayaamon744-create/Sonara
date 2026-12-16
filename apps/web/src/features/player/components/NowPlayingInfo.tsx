import { Disc3, Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { ExplicitBadge, PreviewBadge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/icon-button';
import { useIsSaved, useToggleSaved } from '@/features/library/hooks';
import { artworkSrcSet } from '@/lib/artwork-url';
import { cn } from '@/lib/cn';
import { selectCurrent, usePlayer } from '../player-store';
import { albumHref, artistHref, isEpisodeId } from '@/lib/episode-track';

/** Artwork + title + artist links for the current track. */
export function NowPlayingInfo({
  className,
  onArtworkClick,
  showLike = true,
}: {
  className?: string;
  onArtworkClick?: () => void;
  showLike?: boolean;
}) {
  const track = usePlayer(selectCurrent);
  const preview = usePlayer(
    (s) =>
      s.stream?.kind === 'PREVIEW' || (!s.stream && selectCurrent(s)?.streamKind === 'PREVIEW'),
  );
  if (!track) return <div className={cn('min-w-0', className)} />;
  const art = (
    <Artwork
      src={track.album?.imageUrl ?? null}
      srcSet={artworkSrcSet(track.album?.imageUrl)}
      sizes="56px"
      alt=""
      fallbackIcon={Disc3}
      className="size-14 shrink-0 !rounded-md"
    />
  );
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      {onArtworkClick ? (
        <button
          type="button"
          onClick={onArtworkClick}
          aria-label="Open full-screen player"
          className="shrink-0 rounded-md"
        >
          {art}
        </button>
      ) : (
        art
      )}
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
          {track.album ? (
            <Link to={albumHref(track) ?? '#'} className="truncate hover:underline">
              {track.title}
            </Link>
          ) : (
            <span className="truncate">{track.title}</span>
          )}
          {track.explicit && <ExplicitBadge />}
          {preview && <PreviewBadge />}
        </p>
        <p className="truncate text-xs text-muted">
          {track.artists.map((a, i) => (
            <span key={a.id}>
              {i > 0 && ', '}
              <Link to={artistHref(track, a.id)} className="hover:text-foreground hover:underline">
                {a.name}
              </Link>
            </span>
          ))}
        </p>
      </div>
      {showLike && !isEpisodeId(track.id) && <LikeCurrent trackId={track.id} title={track.title} />}
    </div>
  );
}

function LikeCurrent({ trackId, title }: { trackId: string; title: string }) {
  const liked = useIsSaved('track', trackId);
  const toggle = useToggleSaved('track');
  return (
    <IconButton
      label={liked ? `Remove ${title} from Liked Songs` : `Save ${title} to Liked Songs`}
      tooltip={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
      icon={<Heart className={cn(liked && 'fill-current')} />}
      size="sm"
      active={liked}
      indicator={false}
      onClick={() => toggle(trackId, liked)}
      className="shrink-0"
    />
  );
}
