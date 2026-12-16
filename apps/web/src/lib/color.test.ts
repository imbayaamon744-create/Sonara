import { describe, expect, it } from 'vitest';
import {
  bestForeground,
  contrastRatio,
  dominantColorFromPixels,
  ensureContrast,
  hexToRgb,
  hslToRgb,
  rgbToHex,
  rgbToHsl,
} from './color';

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

describe('color utils', () => {
  it('parses and formats hex', () => {
    expect(hexToRgb('#1ED760')).toEqual({ r: 30, g: 215, b: 96 });
    expect(hexToRgb('fff')).toEqual(WHITE);
    expect(hexToRgb('nope')).toBeNull();
    expect(rgbToHex({ r: 30, g: 215, b: 96 })).toBe('#1ED760');
  });

  it('computes WCAG contrast', () => {
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 0);
    expect(contrastRatio(WHITE, WHITE)).toBeCloseTo(1, 5);
  });

  it('round-trips HSL', () => {
    const c = { r: 20, g: 184, b: 166 };
    const { h, s, l } = rgbToHsl(c);
    const back = hslToRgb(h, s, l);
    expect(Math.round(back.r)).toBe(20);
    expect(Math.round(back.g)).toBe(184);
    expect(Math.round(back.b)).toBe(166);
  });

  it('ensures contrast by darkening on light backgrounds', () => {
    const bg = hexToRgb('#F7F7FA')!;
    const green = hexToRgb('#1ED760')!;
    expect(contrastRatio(green, bg)).toBeLessThan(4.5);
    const fixed = ensureContrast(green, bg, 4.5);
    expect(contrastRatio(fixed, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('ensures contrast by lightening on dark backgrounds', () => {
    const bg = hexToRgb('#0B0B0F')!;
    const navy = hexToRgb('#1E3A8A')!;
    const fixed = ensureContrast(navy, bg, 4.5);
    expect(contrastRatio(fixed, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('picks the most legible foreground', () => {
    expect(bestForeground([hexToRgb('#1ED760')!, hexToRgb('#14B8A6')!], [BLACK, WHITE])).toBe(
      BLACK,
    );
    expect(bestForeground([hexToRgb('#4C1D95')!], [BLACK, WHITE])).toBe(WHITE);
  });

  it('extracts a vivid dominant colour and ignores transparent pixels', () => {
    // 2 red pixels, 1 near-black, 1 transparent blue
    const px = [220, 30, 40, 255, 220, 30, 40, 255, 5, 5, 5, 255, 0, 0, 255, 0];
    const c = dominantColorFromPixels(px)!;
    expect(c.r).toBeGreaterThan(150);
    expect(c.b).toBeLessThan(80);
    expect(dominantColorFromPixels([0, 0, 0, 0])).toBeNull();
  });
});
