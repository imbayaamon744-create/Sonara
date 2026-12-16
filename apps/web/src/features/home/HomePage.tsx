import { useQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Rail, RailItem } from '@/components/page/Rail';
import { MediaCardSkeleton, Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/hooks';
import { HomeItemCard } from '@/features/catalog/HomeItemCard';
import { homeItemKey } from '@/features/catalog/to-ui';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { greeting } from './greeting';

export default function HomePage() {
  const { user } = useSession();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: libraryKeys.home,
    queryFn: libraryApi.home,
    staleTime: 2 * 60_000,
  });
  const name = user?.profile.displayName.split(' ')[0];

  return (
    <div className="pb-10">
      <div className="bg-gradient-to-b from-[rgb(var(--art-color))] to-transparent to-[18rem] px-4 pb-6 pt-20 sm:px-6">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">
          {greeting()}
          {name ? `, ${name}` : ''}
        </h1>
        {/* Quick picks */}
        <ul
          aria-label="Quick picks"
          className="mt-6 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4"
        >
          <li>
            <Link
              to="/collection/tracks"
              className="group flex h-14 items-center gap-3 overflow-hidden rounded-lg bg-foreground/[0.07] pr-2 text-sm font-semibold transition-colors can-hover:hover:bg-foreground/[0.14] sm:h-16"
            >
              <span
                aria-hidden
                className="flex h-full aspect-square items-center justify-center bg-gradient-to-br from-indigo-600 to-teal-300 text-white"
              >
                <Heart className="size-6 fill-current" />
              </span>
              Liked Songs
            </Link>
          </li>
          {isPending
            ? Array.from({ length: 7 }, (_, i) => (
                <li key={i}>
                  <Skeleton className="h-14 rounded-lg sm:h-16" />
                </li>
              ))
            : data?.quickPicks.slice(0, 7).map((item, i) => (
                <li key={homeItemKey(item)}>
                  <HomeItemCard item={item} layout="compact" priority={i < 4} />
                </li>
              ))}
        </ul>
      </div>

      {isError && (
        <div className="px-4 sm:px-6">
          <p className="text-muted">Couldn’t load your home feed.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-2 min-h-11 font-semibold underline"
          >
            Try again
          </button>
        </div>
      )}

      <div className="flex flex-col gap-10">
        {isPending
          ? Array.from({ length: 3 }, (_, r) => (
              <div key={r} className="flex flex-col gap-3 px-4 sm:px-6">
                <Skeleton className="h-7 w-48" />
                <div className="flex gap-4 overflow-hidden">
                  {Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="w-36 shrink-0 sm:w-44">
                      <MediaCardSkeleton />
                    </div>
                  ))}
                </div>
              </div>
            ))
          : data?.sections.map((section) => (
              <Rail
                key={section.id}
                id={section.id}
                title={section.title}
                subtitle={section.subtitle}
                href={section.id === 'genres' ? '/search' : undefined}
              >
                {section.items.map((item) => (
                  <RailItem key={homeItemKey(item)}>
                    <HomeItemCard item={item} />
                  </RailItem>
                ))}
              </Rail>
            ))}
      </div>
    </div>
  );
}
