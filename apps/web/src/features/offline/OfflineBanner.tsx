import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useOnline } from './use-online';

/** Thin status strip while the device is offline. */
export function OfflineBanner() {
  const online = useOnline();
  const { t } = useTranslation();
  const { pathname } = useLocation();
  if (online) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-elevated px-4 py-1.5 text-center text-xs font-semibold"
    >
      <WifiOff aria-hidden className="size-3.5" />
      {t('offline.banner')}
      {pathname !== '/downloads' && (
        <Link to="/downloads" className="underline">
          {t('offline.playDownloads')}
        </Link>
      )}
    </div>
  );
}
