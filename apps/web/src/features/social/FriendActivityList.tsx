import type { FriendActivity } from '@sonara/shared';
import { Play, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { albumHref } from '@/lib/episode-track';
import { timeAgo } from '@/lib/relative-time';
import { usePlayActions } from '@/features/player/use-play-actions';
import { useFriendActivity } from './hooks';

/** What the people you follow are listening to; live entries update in real time. */
export function FriendActivityList({ compact = false }: { compact?: boolean }) {
  const { data, isPending, isError, refetch } = useFriendActivity();
  if (isPending) {
    return (
      <ul aria-label="Loading friend activity" className="flex flex-col gap-4">
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i} className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-36" />
            </div>
          </li>
        ))}
      </ul>
    );
  }
  if (isError) {
    return (
      <p className="text-sm text-muted">
        Couldn’t load friend activity.{' '}
        <button type="button" className="underline" onClick={() => void refetch()}>
          Try again
        </button>
      </p>
    );
  }
  if (!data.length) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm text-muted">
        <Users aria-hidden className="size-8" />
        <p>
          Follow friends to see what they’re listening to. Find people from playlists you like, or
          share your profile link.
        </p>
      </div>
    );
  }
  return (
    <ul
      aria-label="Friend activity"
      className={compact ? 'flex flex-col gap-4' : 'flex flex-col gap-5'}
    >
      {data.map((a) => (
        <ActivityItem key={a.user.id} a={a} />
      ))}
    </ul>
  );
}

function ActivityItem({ a }: { a: FriendActivity }) {
  const { playList } = usePlayActions();
  const href = albumHref(a.track);
  return (
    <li className="flex items-start gap-3">
      <Link to={`/user/${a.user.username}`} className="relative shrink-0 rounded-full">
        <Avatar name={a.user.displayName} src={a.user.avatarUrl} size="md" decorative />
        {a.live && (
          <span
            aria-hidden
            className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-surface bg-accent motion-safe:animate-pulse"
          />
        )}
      </Link>
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex items-baseline justify-between gap-2">
          <Link to={`/user/${a.user.username}`} className="truncate font-semibold hover:underline">
            {a.user.displayName}
          </Link>
          <span className="shrink-0 text-xs text-muted">
            {a.live ? <span className="text-accent">Listening now</span> : timeAgo(a.playedAt)}
          </span>
        </div>
        <p className="truncate">
          {href ? (
            <Link to={href} className="hover:underline">
              {a.track.title}
            </Link>
          ) : (
            a.track.title
          )}
          <span className="text-muted"> • {a.track.artists.map((x) => x.name).join(', ')}</span>
        </p>
        <button
          type="button"
          onClick={() => playList([a.track], 0, a.context)}
          className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-full text-xs font-semibold text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Play ${a.track.title}, which ${a.user.displayName} ${a.live ? 'is playing' : 'played'}`}
        >
          <Play aria-hidden className="size-3.5" fill="currentColor" /> Play
        </button>
      </div>
    </li>
  );
}
