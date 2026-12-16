import { describe, expect, it } from 'vitest';
import { contrastRatio, hexToRgb, type Rgb } from '@/lib/color';
import { ACCENT_PRESETS, accentVars, resolveAccentColors } from './accents';

const parse = (v: string | undefined): Rgb => {
  const [r, g, b] = (v ?? '').split(' ').map(Number);
  return { r: r!, g: g!, b: b! };
};

const SURFACES = {
  dark: ['#0B0B0F', '#15151B', '#1E1E26'],
  light: ['#F7F7FA', '#FFFFFF', '#EEEEF3'],
} as const;

describe('accentVars', () => {
  const choices = [...ACCENT_PRESETS.map((p) => p.id), '#123456', '#FFFF00', '#808080'];

  for (const mode of ['dark', 'light'] as const) {
    for (const choice of choices) {
      it(`${choice} meets WCAG AA in ${mode} mode`, () => {
        const vars = accentVars(choice, mode);
        const text = parse(vars['--accent-text']);
        const accent = parse(vars['--accent']);
        const accentTo = parse(vars['--accent-to']);
        const fg = parse(vars['--accent-foreground']);
        for (const hex of SURFACES[mode]) {
          const bg = hexToRgb(hex)!;
          expect(contrastRatio(text, bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(accent, bg)).toBeGreaterThanOrEqual(3);
        }
        // Button labels on the gradient are normal-size text: AA requires 4.5:1.
        expect(contrastRatio(fg, accent)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(fg, accentTo)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('falls back to the default preset for garbage input', () => {
    expect(resolveAccentColors('not-a-color')).toEqual(resolveAccentColors('sonara'));
  });
});
