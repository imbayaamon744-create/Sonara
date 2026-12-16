import { AudioEngine } from './audio-engine';
import { configureEngine } from './player-store';

let configured = false;

/** Installs the real audio engine (created lazily on first play). Tests install a fake instead. */
export function ensureRealEngine(): void {
  if (configured) return;
  configured = true;
  configureEngine(() => new AudioEngine());
}
