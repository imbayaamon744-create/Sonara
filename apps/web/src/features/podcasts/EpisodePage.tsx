import { useQuery } from '@tanstack/react-query';
import { Link2, Mic2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { ActionMenuButton } from '@/components/ui/menu';
import { copyLink } from '@/lib/share';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { podcastApi, podcastKeys } from './api';
import { episodeMeta } from './episode-meta';
import { PlayLatestButton } from './PlayLatestButton';

export default function EpisodePage() {
  const { id = '' } = useParams();
  const {
    data: ep,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: podcastKeys.episode(id),
    queryFn: () => podcastApi.episode(id),
  });
  if (isPending) return <PageLoading />;
  if (error || !ep) return <PageError error={error} onRetry={() => void refetch()} />;
  return (
    <div className="pb-10">
      <PageHero
        eyebrow="Podcast episode"
        title={ep.title}
        imageUrl={ep.imageUrl ?? ep.podcast.imageUrl}
        fallbackIcon={Mic2}
        meta={
          <span className="text-muted">
            <Link
              to={`/podcast/${ep.podcast.id}`}
              className="font-semibold text-foreground hover:underline"
            >
              {ep.podcast.title}
            </Link>
            {' • '}
            {episodeMeta(ep)}
          </span>
        }
      />
      <ActionBar>
        <PlayLatestButton episode={ep} podcast={ep.podcast} />
        <ActionMenuButton
          label={`More options for ${ep.title}`}
          size="lg"
          items={[
            {
              id: 'share',
              label: 'Copy episode link',
              icon: Link2,
              onSelect: () => void copyLink(`/episode/${ep.id}`, ep.title),
            },
          ]}
        />
      </ActionBar>
      <section aria-labelledby="notes-heading" className="max-w-3xl px-4 sm:px-6">
        <h2 id="notes-heading" className="mb-3 font-display text-2xl font-bold">
          Episode notes
        </h2>
        {ep.notesHtml ? (
          <div
            className="prose-notes text-muted [&_a]:text-foreground [&_a]:underline [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-3 [&_ul]:list-disc"
            // Sanitised on the server (allowlist: p, br, b, strong, i, em, lists, links).
            dangerouslySetInnerHTML={{ __html: ep.notesHtml }}
          />
        ) : (
          <p className="text-muted">No notes for this episode.</p>
        )}
      </section>
    </div>
  );
}
