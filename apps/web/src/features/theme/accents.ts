import { ensureContrast, hexToRgb, rgbChannels, shiftHue, type Rgb } from '@/lib/color';

export type ThemeMode = 'dark' | 'light';
export type ThemePreference = ThemeMode | 'system';

export interface AccentPreset {
  id: string;
  name: string;
  from: string;
  to: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'sonara', name: 'Sonara', from: '#1ED760', to: '#14B8A6' },
  { id: 'ocean', name: 'Ocean', from: '#38BDF8', to: '#6366F1' },
  { id: 'violet', name: 'Violet', from: '#A855F7', to: '#EC4899' },
  { id: 'sunset', name: 'Sunset', from: '#FB923C', to: '#F43F5E' },
  { id: 'gold', name: 'Gold', from: '#FACC15', to: '#F97316' },
  { id: 'rose', name: 'Rose', from: '#FB7185', to: '#E879F9' },
];

export const DEFAULT_ACCENT = 'sonara';

const SURFACES: Record<ThemeMode, { background: Rgb; surface: Rgb; elevated: Rgb }> = {
  dark: {
    background: hexToRgb('#0B0B0F')!,
    surface: hexToRgb('#15151B')!,
    elevated: hexToRgb('#1E1E26')!,
  },
  light: {
    background: hexToRgb('#F7F7FA')!,
    surface: hexToRgb('#FFFFFF')!,
    elevated: hexToRgb('#EEEEF3')!,
  },
};

const INK_DARK = hexToRgb('#06140C')!;
const INK_LIGHT = hexToRgb('#FFFFFF')!;

/** A preset id or a custom "#RRGGBB" colour. */
export type AccentChoice = string;

export function resolveAccentColors(choice: AccentChoice): { from: Rgb; to: Rgb } {
  const preset = ACCENT_PRESETS.find((p) => p.id === choice);
  if (preset) return { from: hexToRgb(preset.from)!, to: hexToRgb(preset.to)! };
  const custom = hexToRgb(choice);
  if (custom) return { from: custom, to: shiftHue(custom, 28) };
  const fallback = ACCENT_PRESETS[0]!;
  return { from: hexToRgb(fallback.from)!, to: hexToRgb(fallback.to)! };
}

/**
 * Computes accessible accent CSS variables for a theme:
 *  - accent / accent-to: gradient stops, ≥3:1 against every surface (WCAG 1.4.11 UI components)
 *  - accent-foreground: ink on the gradient; stops are nudged until labels reach ≥4.5:1
 *  - accent-text: accent used as text, ≥4.5:1 against every surface (WCAG 1.4.3)
 */
export function accentVars(choice: AccentChoice, mode: ThemeMode): Record<string, string> {
  const s = SURFACES[mode];
  const { from, to } = resolveAccentColors(choice);
  const bgs = [s.background, s.surface, s.elevated];
  const fit = (c: Rgb, min: number) => bgs.reduce((acc, bg) => ensureContrast(acc, bg, min), c);

  let accent = fit(from, 3);
  let accentTo = fit(to, 3);
  const text = fit(from, 4.5);
  // Ink polarity matches the theme's surfaces (dark ink in dark mode, white in light mode), so
  // pushing a stop away from the ink also pushes it away from the surfaces — both constraints
  // are satisfied by a single monotonic lightness adjustment.
  const fg = mode === 'dark' ? INK_DARK : INK_LIGHT;
  accent = ensureContrast(accent, fg, 4.5);
  accentTo = ensureContrast(accentTo, fg, 4.5);
  return {
    '--accent': rgbChannels(accent),
    '--accent-to': rgbChannels(accentTo),
    '--accent-foreground': rgbChannels(fg),
    '--accent-text': rgbChannels(text),
    '--ring': rgbChannels(text),
  };
}
