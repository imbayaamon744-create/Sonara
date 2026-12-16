import { isBrowser } from './env.js';

export const hasServiceWorker = (): boolean =>
  isBrowser() && 'serviceWorker' in navigator && window.isSecureContext !== false;
