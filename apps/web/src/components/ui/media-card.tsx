import { Disc3, ListMusic, Mic2, Pause, Play, Radio, User, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Artwork, type ArtworkProps } from './artwork';
import { IconButton } from './icon-button';
import { ContextMenuArea, type MenuAction } from './menu';

export type MediaKind = 'album' | 'playlist' | 'artist' | 'podcast' | 'episode' | 'mix';

const FALLBACK_ICON: Record<MediaKind, LucideIcon> = {
  album: Disc3,
  playlist: ListMusic,
  artist: User,
  podcast: Mic2,
  episode: Mic2,
  mix: Radio,
};

export interface MediaCardProps {
  kind: MediaKind;
  title: string;
  subtitle?: ReactNode;
  href: string;
  image?: Pick<ArtworkProps, 'src' | 'srcSet' | 'sources' | 'placeholder'>;
  /** tile: vertical grid/rail card · compact: dense horizontal card (home quick-picks). */
  layout?: 'tile' | 'compact';
  onPlay?: () => void;
  /** This item is the current playback context. */
  isActive?: boolean;
  isPlaying?: boolean;
  menuItems?: MenuAction[];
  priority?: boolean;
  className?: string;
}

export function MediaCard({
  kind,
  title,
  subtitle,
  href,
  image,
  layout = 'tile',
  onPlay,
  isActive,
  isPlaying,
  menuItems = [],
  priority,
  className,
}: MediaCardProps) {
  const playingHere = !!isActive && !!isPlaying;
  const playButton = onPlay && (
    <IconButton
      label={`${playingHere ? 'Pause' : 'Play'} ${title}`}
      icon={
        playingHere ? (
          <Pause fill="currentColor" />
        ) : (
          <Play fill="currentColor" className="ml-0.5" />
        )
      }
      variant="accent"
      size={layout === 'tile' ? 'lg' : 'md'}
      tooltip={false}
      onClick={onPlay}
      className={cn(
        'z-10 shadow-lift transition-[opacity,transform] duration-200',
        // Hover-reveal on mouse devices; always visible on touch, focus and while playing.
        !playingHere &&
          'can-hover:translate-y-2 can-hover:opacity-0 can-hover:group-hover:translate-y-0 can-hover:group-hover:opacity-100 can-hover:group-focus-within:translate-y-0 can-hover:group-focus-within:opacity-100',
      )}
    />
  );

  const titleLink = (
    <Link
      to={href}
      className={cn(
        'block truncate font-semibold outline-none',
        // Stretched link: the whole card is clickable, while the play button stays a sibling.
        'after:absolute after:inset-0 after:rounded-[inherit] after:content-[""] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-ring',
        isActive && 'text-accent-text',
      )}
    >
      {title}
    </Link>
  );

  const card =
    layout === 'compact' ? (
      <div
        className={cn(
          'group relative flex h-14 items-center gap-3 overflow-hidden rounded-lg bg-foreground/[0.07] pr-2 transition-colors sm:h-16',
          'can-hover:hover:bg-foreground/[0.14] focus-within:bg-foreground/[0.14]',
          className,
        )}
      >
        <Artwork
          {...image}
          alt=""
          shape="square"
          sizes="64px"
          priority={priority}
          fallbackIcon={FALLBACK_ICON[kind]}
          className="h-full w-auto shrink-0 shadow-none"
        />
        <div
          className={cn(
            'min-w-0 flex-1 text-sm',
            // Title uses the full width until the overlaid play button appears.
            playButton && 'can-hover:group-hover:pr-12 can-hover:group-focus-within:pr-12',
            playingHere && 'pr-12',
          )}
        >
          {titleLink}
        </div>
        {playButton && (
          <div className="absolute right-2 top-1/2 z-10 -translate-y-1/2 touch:hidden">
            {playButton}
          </div>
        )}
      </div>
    ) : (
      <div
        className={cn(
          'group relative flex flex-col gap-2 rounded-xl p-3 transition-colors',
          'can-hover:hover:bg-foreground/[0.06] focus-within:bg-foreground/[0.06]',
          className,
        )}
      >
        <div className="relative">
          <Artwork
            {...image}
            alt=""
            shape={kind === 'artist' ? 'round' : 'rounded'}
            sizes="(min-width: 1536px) 14vw, (min-width: 1024px) 18vw, (min-width: 640px) 28vw, 42vw"
            priority={priority}
            fallbackIcon={FALLBACK_ICON[kind]}
          />
          {playButton && <div className="absolute bottom-2 right-2">{playButton}</div>}
        </div>
        <div
          className={cn(
            'flex min-w-0 flex-col gap-0.5',
            kind === 'artist' && 'items-center text-center',
          )}
        >
          {titleLink}
          {subtitle && <div className="line-clamp-2 text-sm text-muted">{subtitle}</div>}
        </div>
      </div>
    );

  return <ContextMenuArea items={menuItems}>{card}</ContextMenuArea>;
}
