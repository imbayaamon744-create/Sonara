import { hasServiceWorker } from '@sonara/platform';
import { toast } from './toast';

/**
 * Registers the service worker (production builds only). When a new version is ready the
 * listener gets a toast and decides when to reload, so playback is never cut off.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !hasServiceWorker()) return;
  void import('virtual:pwa-register')
    .then(({ registerSW }) => {
      const update = registerSW({
        onNeedRefresh() {
          toast('A new version of Sonara is ready.', {
            duration: Infinity,
            action: { label: 'Reload', onClick: () => void update(true) },
          });
        },
        onRegisterError() {
          /* offline support is a bonus: the app works without it */
        },
      });
    })
    .catch(() => undefined);
}
