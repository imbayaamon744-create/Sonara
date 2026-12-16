import { isBrowser, isIOS, isStandalone } from './env.js';

/** Chromium's non-standard install prompt event. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallMode = 'installed' | 'prompt' | 'ios-guide' | 'unavailable';

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<(mode: InstallMode) => void>();

export function getInstallMode(): InstallMode {
  if (!isBrowser()) return 'unavailable';
  if (isStandalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isIOS()) return 'ios-guide';
  return 'unavailable';
}

/** Captures `beforeinstallprompt` so the app can show its own install button. */
export function initInstallPrompt(): () => void {
  if (!isBrowser()) return () => undefined;
  const onPrompt = (e: Event): void => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l(getInstallMode()));
  };
  const onInstalled = (): void => {
    deferred = null;
    listeners.forEach((l) => l('installed'));
  };
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

export function onInstallModeChange(cb: (mode: InstallMode) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const evt = deferred;
  deferred = null;
  await evt.prompt();
  const choice = await evt.userChoice;
  return choice.outcome === 'accepted';
}
