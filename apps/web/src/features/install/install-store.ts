import {
  getInstallMode,
  initInstallPrompt,
  onInstallModeChange,
  promptInstall,
  type InstallMode,
} from '@sonara/platform';
import { create } from 'zustand';

interface InstallState {
  mode: InstallMode;
  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;
}

export const useInstall = create<InstallState>()((set) => ({
  mode: 'unavailable',
  guideOpen: false,
  setGuideOpen: (guideOpen) => set({ guideOpen }),
}));

/** Call once at startup: tracks whether the app can be installed and how. */
export function startInstallTracking(): () => void {
  const stop = initInstallPrompt();
  useInstall.setState({ mode: getInstallMode() });
  const off = onInstallModeChange((mode) => useInstall.setState({ mode }));
  return () => {
    stop();
    off();
  };
}

/** Chromium: the browser's own install dialog. iOS: our step-by-step guide. */
export async function installApp(): Promise<void> {
  const { mode } = useInstall.getState();
  if (mode === 'prompt') {
    await promptInstall();
    useInstall.setState({ mode: getInstallMode() });
  } else if (mode === 'ios-guide') useInstall.getState().setGuideOpen(true);
}
