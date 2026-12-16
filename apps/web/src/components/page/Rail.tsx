import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { IconButton } from '@/components/ui/icon-button';

export interface RailProps {
  id: string;
  title: string;
  subtitle?: string;
  /** "Show all" link target. */
  href?: string;
  children: ReactNode;
}

/** Horizontally scrolling row of cards (swipe on touch, buttons for mouse/keyboard). */
export function Rail({ id, title, subtitle, href, children }: RailProps) {
  const scroller = useRef<HTMLUListElement>(null);
  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
  };
  return (
    <section aria-labelledby={`rail-${id}`} className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4 px-4 sm:px-6">
        <div className="min-w-0">
          {subtitle && (
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">{subtitle}</p>
          )}
          <h2 id={`rail-${id}`} className="truncate font-display text-2xl font-bold">
            {href ? (
              <Link to={href} className="hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {href && (
            <Link
              to={href}
              className="mr-2 text-sm font-semibold text-muted hover:text-foreground hover:underline"
            >
              Show all
            </Link>
          )}
          <IconButton
            label={`Scroll ${title} left`}
            icon={<ChevronLeft />}
            size="sm"
            variant="subtle"
            onClick={() => scrollBy(-1)}
            className="hidden touch:hidden sm:inline-flex"
          />
          <IconButton
            label={`Scroll ${title} right`}
            icon={<ChevronRight />}
            size="sm"
            variant="subtle"
            onClick={() => scrollBy(1)}
            className="hidden touch:hidden sm:inline-flex"
          />
        </div>
      </div>
      <ul
        ref={scroller}
        className="flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
    </section>
  );
}

/** Fixed-width rail slot. */
export function RailItem({ children }: { children: ReactNode }) {
  return <li className="w-36 shrink-0 snap-start sm:w-44 2xl:w-52">{children}</li>;
}
