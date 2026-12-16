import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_ACCENT, type AccentChoice, type ThemePreference } from '@/features/theme/accents';

export const PREFS_STORAGE_KEY = 'sonara:prefs';

interface PreferencesState {
  theme: ThemePreference;
  accent: AccentChoice;
  setTheme: (theme: ThemePreference) => void;
  setAccent: (accent: AccentChoice) => void;
}

/** Storage that silently no-ops when localStorage is unavailable (Safari private mode, etc.). */
const safeStorage = createJSONStorage(() => {
  try {
    const k = '__sonara_probe__';
    localStorage.setItem(k, k);
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (key) => mem.get(key) ?? null,
      setItem: (key, value) => void mem.set(key, value),
      removeItem: (key) => void mem.delete(key),
    };
  }
});

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      accent: DEFAULT_ACCENT,
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
    }),
    {
      name: PREFS_STORAGE_KEY,
      version: 1,
      storage: safeStorage,
      partialize: (s) => ({ theme: s.theme, accent: s.accent }),
    },
  ),
);
