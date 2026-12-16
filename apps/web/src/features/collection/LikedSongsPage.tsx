import { useInfiniteQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { useMemo } from 'react';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { CollectionPlayButton } from '@/components/page/actions';
import { useSession } from '@/features/auth/hooks';
import { TrackList } from '@/features/catalog/TrackList';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { usePlayActions } from '@/features/player/use-play-actions';

const PAGE = 100;

export default function LikedSongsPage() {
  const { user } = useSession();
  const { playList } = usePlayActions();
  const q = useInfiniteQuery({
    queryKey: libraryKeys.likes,
    queryFn: ({ pageParam }) => libraryApi.likes(pageParam, PAGE),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.offset + last.items.length < last.total ? last.offset + last.items.length : undefined,
  });
  const tracks = useMemo(
    () => q.data?.pages.flatMap((p) => p.items.map((i) => i.track)) ?? [],
    [q.data],
  );
  if (q.isPending) return <PageLoading />;
  if (q.error) return <PageError error={q.error} onRetry={() => void q.refetch()} />;
  const total = q.data.pages[0]?.total ?? 0;
  const context = { type: 'liked' as const, id: null };
  return (
    <div className="pb-10">
      <PageHero
        eyebrow="Playlist"
        title="Liked Songs"
        imageUrl={null}
        fallbackIcon={Heart}
        color="#4338ca"
        art={
          <div
            aria-hidden
            className="flex size-48 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-teal-300 text-white shadow-lift md:size-56"
          >
            <Heart className="size-20 fill-current" />
          </div>
        }
        meta={
          <>
            {user && <span className="font-semibold">{user.profile.displayName}</span>}
            <span className="text-muted">
              • {total} {total === 1 ? 'song' : 'songs'}
            </span>
          </>
        }
      />
      <ActionBar>
        <CollectionPlayButton
          context={context}
          label="Liked Songs"
          disabled={total === 0}
          onPlay={() => playList(tracks, 0, context)}
        />
      </ActionBar>
      <div className="px-2 sm:px-4">
        {total === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <Heart aria-hidden className="size-12 text-muted" />
            <h2 className="font-display text-2xl font-bold">Songs you like will appear here</h2>
            <p className="text-muted">Save songs by tapping the heart icon.</p>
          </div>
        ) : (
          <TrackList
            tracks={tracks}
            label="Liked songs"
            context={context}
            onEndReached={() => {
              if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
            }}
          />
        )}
        {q.hasNextPage && tracks.length <= 100 && (
          <button
            type="button"
            onClick={() => void q.fetchNextPage()}
            className="mt-4 min-h-11 px-4 text-sm font-bold text-muted hover:text-foreground"
          >
            {q.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
      </div>
    </div>
  );
}
