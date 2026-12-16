import { useEffect } from 'react';
import { usePreferences } from '@/stores/preferences';
import { applyTheme } from './apply-theme';

/** Keeps <html> in sync with the theme preference and OS colour-scheme changes. */
export function ThemeController() {
  const theme = usePreferences((s) => s.theme);
  const accent = usePreferences((s) => s.accent);

  useEffect(() => {
    applyTheme(theme, accent);
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => applyTheme('system', accent);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [theme, accent]);

  return null;
}
