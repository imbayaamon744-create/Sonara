import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { catalogApi, catalogKeys } from '../catalog/api';
import { GenreTile } from '../catalog/GenreTile';

/** "Browse all" — one colour tile per genre/mood. */
export function BrowseGenres() {
  const { data, isPending } = useQuery({
    queryKey: catalogKeys.genres,
    queryFn: catalogApi.genres,
    staleTime: 60 * 60_000,
  });
  return (
    <section aria-labelledby="browse-all" className="mt-10">
      <h2 id="browse-all" className="mb-4 text-2xl font-bold">
        Browse all
      </h2>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {isPending
          ? Array.from({ length: 12 }, (_, i) => (
              <li key={i}>
                <Skeleton className="aspect-[16/10] rounded-xl" />
              </li>
            ))
          : data?.map((g) => (
              <li key={g.slug}>
                <GenreTile genre={g} />
              </li>
            ))}
      </ul>
    </section>
  );
}
