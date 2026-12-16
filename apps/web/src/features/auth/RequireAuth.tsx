import { useTranslation } from 'react-i18next';
import { Link, Outlet, Navigate, useLocation } from 'react-router-dom';
import { PageFallback } from '@/components/layout/PageFallback';
import { Button } from '@/components/ui/button';
import { useSession } from './hooks';

/** Layout route guard: signed-out visitors go to /login and come back afterwards. */
export function RequireAuth() {
  const { status, error, refetch } = useSession();
  const location = useLocation();
  const { t } = useTranslation();

  if (status === 'loading') return <PageFallback />;
  if (error) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return (
        <div role="alert" className="flex flex-col items-start gap-4 px-6 pb-6 pt-20">
          <h1 className="text-2xl font-bold">{t('offline.title')}</h1>
          <p className="text-muted">{t('offline.body')}</p>
          <Button asChild>
            <Link to="/downloads">{t('offline.playDownloads')}</Link>
          </Button>
        </div>
      );
    }
    return (
      <div role="alert" className="flex flex-col items-start gap-4 px-6 pb-6 pt-20">
        <h1 className="text-2xl font-bold">We can’t reach Sonara right now</h1>
        <p className="text-muted">{error.message}</p>
        <Button onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  }
  if (status === 'anonymous') {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />
    );
  }
  return <Outlet />;
}
