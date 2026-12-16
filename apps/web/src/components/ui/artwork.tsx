import { Disc3, type LucideIcon } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';

export interface ArtworkSource {
  srcSet: string;
  type: string;
}

export interface ArtworkProps {
  src?: string | null;
  srcSet?: string;
  /** e.g. "(min-width: 1024px) 200px, 45vw". */
  sizes?: string;
  /** Modern formats first, e.g. [{ type: 'image/webp', srcSet }]; `src` is the JPEG fallback. */
  sources?: ArtworkSource[];
  /** Empty string for decorative artwork next to a visible title. */
  alt: string;
  shape?: 'square' | 'rounded' | 'round';
  fallbackIcon?: LucideIcon;
  /** Shown while loading (e.g. dominant colour or decoded blurhash data URL). */
  placeholder?: { color?: string; image?: string };
  /** Above-the-fold artwork: eager load + high fetch priority. */
  priority?: boolean;
  className?: string;
}

const SHAPES = { square: 'rounded-none', rounded: 'rounded-xl', round: 'rounded-full' } as const;

export function Artwork(props: ArtworkProps) {
  // Re-mount per src so loaded/error state resets cleanly.
  return <ArtworkInner key={props.src ?? 'none'} {...props} />;
}

function ArtworkInner({
  src,
  srcSet,
  sizes,
  sources,
  alt,
  shape = 'rounded',
  fallbackIcon: Fallback = Disc3,
  placeholder,
  priority,
  className,
}: ArtworkProps) {
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>(src ? 'loading' : 'error');
  const style: CSSProperties = {
    backgroundColor: placeholder?.color,
    backgroundImage: placeholder?.image ? `url("${placeholder.image}")` : undefined,
    backgroundSize: 'cover',
  };

  return (
    <div
      className={cn(
        'relative aspect-square overflow-hidden bg-elevated shadow-soft',
        SHAPES[shape],
        className,
      )}
      style={state === 'loaded' ? undefined : style}
    >
      {state === 'error' ? (
        <div
          role={alt ? 'img' : undefined}
          aria-label={alt || undefined}
          aria-hidden={alt ? undefined : true}
          className="flex size-full items-center justify-center bg-gradient-to-br from-elevated to-surface text-muted"
        >
          <Fallback aria-hidden className="size-1/3" strokeWidth={1.5} />
        </div>
      ) : (
        <picture>
          {sources?.map((s) => (
            <source key={s.type} type={s.type} srcSet={s.srcSet} sizes={sizes} />
          ))}
          <img
            src={src ?? undefined}
            srcSet={srcSet}
            sizes={sizes}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            // React 18 only forwards the lowercase attribute without warnings.
            {...{ fetchpriority: priority ? 'high' : 'auto' }}
            draggable={false}
            ref={(img) => {
              if (img?.complete && img.naturalWidth > 0 && state === 'loading') setState('loaded');
            }}
            onLoad={() => setState('loaded')}
            onError={() => setState('error')}
            className={cn(
              'size-full object-cover transition-opacity duration-300',
              state === 'loaded' ? 'opacity-100' : 'opacity-0',
            )}
          />
        </picture>
      )}
    </div>
  );
}
