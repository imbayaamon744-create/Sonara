import './lib/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installAudioUnlock } from '@sonara/platform';
import { App } from './app/App';
import { ensureRealEngine } from './features/player/engine-setup';
import { installChunkReload } from './lib/chunk-reload';
import { registerServiceWorker } from './lib/pwa';
import { startInstallTracking } from './features/install/install-store';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/globals.css';

// iOS/Safari: unlock audio + resume AudioContext on the first user gesture.
installAudioUnlock();
// Recover from stale code chunks after a deploy.
installChunkReload();
ensureRealEngine();
// Installable app + offline app shell (production only).
registerServiceWorker();
// Capture the install prompt early (Chromium fires it once, soon after load).
startInstallTracking();

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
