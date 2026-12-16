import { ApiError } from '@/lib/api';
import { Skeleton } from '@/components/ui/skeleton';
import { TrackRowSkeleton } from '@/components/ui/skeleton';
import { Link } from 'react-router-dom';

/** Skeleton for detail pages (hero + track rows). */
export function PageLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="pb-10">
      <div className="flex flex-col items-center gap-6 px-4 pb-6 pt-20 sm:flex-row sm:items-end sm:px-6">
        <Skeleton className="size-48 rounded-xl md:size-56" />
        <div className="flex w-full max-w-md flex-col gap-3">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-4 w-48" />
        </div>
      </div>
      <div className="flex flex-col gap-1 px-4 sm:px-6">
        {Array.from({ length: 8 }, (_, i) => (
          <TrackRowSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export function PageError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <div className="flex flex-col items-center gap-3 px-6 pt-32 text-center">
      <h1 className="font-display text-2xl font-bold">
        {notFound ? 'Couldn’t find that page' : 'Something went wrong'}
      </h1>
      <p className="max-w-md text-muted">
        {notFound
          ? 'It may have been removed, made private, or the link is wrong.'
          : error instanceof ApiError
            ? error.message
            : 'Check your connection and try again.'}
      </p>
      <div className="flex gap-3">
        {!notFound && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-full bg-foreground px-6 font-bold text-background"
          >
            Try again
          </button>
        )}
        <Link
          to="/"
          className="flex min-h-11 items-center rounded-full border border-foreground/30 px-6 font-bold"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}
