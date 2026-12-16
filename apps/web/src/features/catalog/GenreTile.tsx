import type { GenreSummary } from '@sonara/shared';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';

/** Colour tile linking to a genre page (dark scrim keeps white text ≥ 4.5:1). */
export function GenreTile({ genre, className }: { genre: GenreSummary; className?: string }) {
  return (
    <Link
      to={`/genre/${genre.slug}`}
      style={{ backgroundColor: genre.color ?? undefined }}
      className={cn(
        'relative block aspect-[16/10] overflow-hidden rounded-xl bg-elevated p-4 text-xl font-bold text-white shadow-soft transition-transform motion-safe:can-hover:hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background forced-colors:border',
        className,
      )}
    >
      <span aria-hidden className="absolute inset-0 bg-gradient-to-br from-black/45 to-black/10" />
      <span className="relative [text-shadow:0_1px_2px_rgb(0_0_0/0.4)]">{genre.name}</span>
    </Link>
  );
}
