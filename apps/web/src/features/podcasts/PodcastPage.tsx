import type { PodcastDetail } from '@sonara/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Mic2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { FollowButton } from '@/components/page/actions';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { ActionMenuButton } from '@/components/ui/menu';
import { ApiError } from '@/lib/api';
import { copyLink } from '@/lib/share';
import { toast } from '@/lib/toast';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { podcastApi, podcastKeys } from './api';
import { EpisodeRow } from './EpisodeRow';
import { PlayLatestButton } from './PlayLatestButton';

export default function PodcastPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const {
    data: p,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: podcastKeys.detail(id),
    queryFn: () => podcastApi.detail(id),
  });
  const sub = useMutation({
    mutationFn: (on: boolean) => podcastApi.subscribe(id, on),
    onMutate: (on) => {
      qc.setQueryData<PodcastDetail>(podcastKeys.detail(id), (old) =>
        old
          ? { ...old, subscribed: on, subscriberCount: old.subscriberCount + (on ? 1 : -1) }
          : old,
      );
    },
    onSuccess: (_d, on) => {
      toast.success(on ? 'Following this show' : 'Unfollowed');
      void qc.invalidateQueries({ queryKey: podcastKeys.browse });
    },
    onError: (e, on) => {
      qc.setQueryData<PodcastDetail>(podcastKeys.detail(id), (old) =>
        old ? { ...old, subscribed: !on } : old,
      );
      toast.error(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    },
  });

  if (isPending) return <PageLoading />;
  if (error || !p) return <PageError error={error} onRetry={() => void refetch()} />;
  return (
    <div className="pb-10">
      <PageHero
        eyebrow="Podcast"
        title={p.title}
        imageUrl={p.imageUrl}
        fallbackIcon={Mic2}
        meta={
          <span className="text-muted">
            {p.publisher}
            {p.categories[0] ? ` • ${p.categories[0]}` : ''}
          </span>
        }
      />
      <ActionBar>
        {p.episodes[0] && <PlayLatestButton episode={p.episodes[0]} podcast={p} />}
        <FollowButton
          following={p.subscribed}
          name={p.title}
          onToggle={() => sub.mutate(!p.subscribed)}
        />
        <ActionMenuButton
          label={`More options for ${p.title}`}
          size="lg"
          items={[
            {
              id: 'share',
              label: 'Copy link to show',
              icon: Link2,
              onSelect: () => void copyLink(`/podcast/${p.id}`, p.title),
            },
          ]}
        />
      </ActionBar>
      <div className="grid gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <section aria-labelledby="episodes-heading">
          <h2 id="episodes-heading" className="mb-2 font-display text-2xl font-bold">
            All episodes
          </h2>
          {p.episodes.length ? (
            <ul aria-label={`${p.title} episodes`}>
              {p.episodes.map((ep) => (
                <EpisodeRow key={ep.id} episode={ep} podcast={p} />
              ))}
            </ul>
          ) : (
            <p className="text-muted">No episodes yet — check back soon.</p>
          )}
        </section>
        {p.description && (
          <aside aria-labelledby="about-heading" className="order-first lg:order-none">
            <h2 id="about-heading" className="mb-2 font-display text-2xl font-bold">
              About
            </h2>
            <p className="whitespace-pre-line text-muted">{p.description}</p>
          </aside>
        )}
      </div>
    </div>
  );
}
