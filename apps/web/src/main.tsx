import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installAudioUnlock } from '@sonara/platform';
import { App } from './app/App';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/globals.css';

// iOS/Safari: unlock audio + resume AudioContext on the first user gesture.
installAudioUnlock();

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
