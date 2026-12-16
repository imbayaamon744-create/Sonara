import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { usePreferences } from '@/stores/preferences';
import { THEME_CACHE_KEY } from './apply-theme';
import { ThemeController } from './ThemeController';
import { AccentPicker, ThemeSwitcher } from './ThemeControls';

// Reset before each test (nothing is mounted yet, so no act() needed).
beforeEach(() => {
  usePreferences.setState({ theme: 'system', accent: 'sonara' });
  localStorage.clear();
});

describe('theme', () => {
  it('applies the chosen theme to <html> and caches vars for first paint', async () => {
    render(
      <>
        <ThemeController />
        <ThemeSwitcher />
      </>,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
    const html = document.documentElement;
    expect(html).toHaveClass('light');
    expect(html).not.toHaveClass('dark');
    const cache = JSON.parse(localStorage.getItem(THEME_CACHE_KEY) ?? '{}');
    expect(cache.pref).toBe('light');
    expect(cache.vars.light['--accent-text']).toMatch(/^\d+ \d+ \d+$/);

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(html).toHaveClass('dark');
  });

  it('applies accent presets as CSS variables', async () => {
    render(
      <>
        <ThemeController />
        <AccentPicker />
      </>,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Ocean' }));
    expect(usePreferences.getState().accent).toBe('ocean');
    expect(document.documentElement.style.getPropertyValue('--accent')).not.toBe('');
    expect(screen.getByRole('radio', { name: 'Ocean' })).toHaveAttribute('aria-checked', 'true');
  });
});
