import type { LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Artwork } from '@/components/ui/artwork';
import { blurhashToDataUrl } from '@/lib/blurhash';
import { useResolvedTheme } from '@/features/theme/useResolvedTheme';
import { useArtColor } from '@/lib/art-color';
import { artworkSrcSet } from '@/lib/artwork-url';
import { cn } from '@/lib/cn';

export interface PageHeroProps {
  /** Small label above the title ("Album", "Public playlist"…). */
  eyebrow: string;
  title: string;
  imageUrl: string | null;
  /** BlurHash placeholder shown while the artwork loads. */
  imageBlurhash?: string | null;
  fallbackIcon: LucideIcon;
  round?: boolean;
  /** Line under the title (owner, year, counts…). */
  meta?: ReactNode;
  description?: ReactNode;
  /** Solid colour when there's no artwork to sample (e.g. a genre colour). */
  color?: string | null;
  /** Custom artwork node (e.g. a gradient "Liked Songs" tile), or false for none. */
  art?: ReactNode | false;
  children?: ReactNode;
}

/** Page header with an album-art-derived gradient that fades into the page. */
export function PageHero({
  eyebrow,
  title,
  imageUrl,
  imageBlurhash,
  fallbackIcon,
  round,
  meta,
  description,
  color,
  art,
  children,
}: PageHeroProps) {
  const mode = useResolvedTheme();
  const sampled = useArtColor(imageUrl, mode);
  const style = sampled
    ? ({ '--art-color': sampled } as CSSProperties)
    : color
      ? ({ backgroundColor: color } as CSSProperties)
      : undefined;
  const long = title.length > 28;
  return (
    <header
      style={style}
      className="relative bg-gradient-to-b from-[rgb(var(--art-color))] to-[rgb(var(--art-color)/0.35)] px-4 pb-6 pt-20 transition-[background] duration-700 sm:px-6"
    >
      {color && !sampled && (
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/10 to-black/50" />
      )}
      <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-end">
        {art === false
          ? null
          : (art ?? (
              <Artwork
                src={imageUrl}
                srcSet={artworkSrcSet(imageUrl)}
                sizes="(min-width: 768px) 232px, 60vw"
                alt=""
                shape={round ? 'round' : 'rounded'}
                fallbackIcon={fallbackIcon}
                placeholder={{ image: blurhashToDataUrl(imageBlurhash) }}
                priority
                className="size-48 shrink-0 shadow-lift md:size-56"
              />
            ))}
        <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:items-start sm:text-left">
          <p className="text-sm font-semibold">{eyebrow}</p>
          <h1
            className={cn(
              'font-display font-extrabold leading-tight [overflow-wrap:anywhere]',
              long ? 'text-3xl md:text-5xl' : 'text-4xl md:text-6xl lg:text-7xl',
            )}
          >
            {title}
          </h1>
          {description && (
            <div className="line-clamp-2 max-w-prose text-sm text-muted">{description}</div>
          )}
          {meta && (
            <div className="flex flex-wrap items-center justify-center gap-x-1 text-sm sm:justify-start">
              {meta}
            </div>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}

/** Row of primary page actions (play, save, more…) under the hero. */
export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center gap-4 bg-gradient-to-b from-[rgb(var(--art-color)/0.35)] to-transparent px-4 py-5 sm:px-6',
        className,
      )}
    >
      {children}
    </div>
  );
}
