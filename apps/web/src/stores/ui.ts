import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState {
  rightPanelOpen: boolean;
  toggleRightPanel: () => void;
  setRightPanelOpen: (open: boolean) => void;
  /** Full-screen "now playing" view (mobile tap on the mini player, desktop expand). */
  fullPlayerOpen: boolean;
  setFullPlayerOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      rightPanelOpen: true,
      toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
      setRightPanelOpen: (rightPanelOpen) => set({ rightPanelOpen }),
      fullPlayerOpen: false,
      setFullPlayerOpen: (fullPlayerOpen) => set({ fullPlayerOpen }),
      shortcutsOpen: false,
      setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
    }),
    { name: 'sonara:ui', version: 1, partialize: (s) => ({ rightPanelOpen: s.rightPanelOpen }) },
  ),
);
