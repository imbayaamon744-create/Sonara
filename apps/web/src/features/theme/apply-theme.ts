import { accentVars, type AccentChoice, type ThemeMode, type ThemePreference } from './accents';

export const THEME_CACHE_KEY = 'sonara:theme-cache';

const META_COLORS: Record<ThemeMode, string> = { dark: '#0B0B0F', light: '#F7F7FA' };

export function systemTheme(): ThemeMode {
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const resolveTheme = (pref: ThemePreference): ThemeMode =>
  pref === 'system' ? systemTheme() : pref;

/**
 * Applies theme class + accent variables to <html>, and caches the computed variables so
 * public/theme-init.js can apply them synchronously on the next load (no flash).
 */
export function applyTheme(pref: ThemePreference, accent: AccentChoice): ThemeMode {
  const mode = resolveTheme(pref);
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
  root.style.colorScheme = mode;

  const vars = { dark: accentVars(accent, 'dark'), light: accentVars(accent, 'light') };
  for (const [k, v] of Object.entries(vars[mode])) root.style.setProperty(k, v);

  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = META_COLORS[mode];
    meta.removeAttribute('media');
  }

  try {
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify({ pref, vars }));
  } catch {
    /* storage unavailable */
  }
  return mode;
}
