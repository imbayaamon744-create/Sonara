/** Small, dependency-free colour helpers (sRGB, WCAG 2.x contrast). */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const clamp = (n: number, min = 0, max = 255): number => Math.min(max, Math.max(min, n));

export function hexToRgb(hex: string): Rgb | null {
  const m = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(clamp(v)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** "R G B" channel string for CSS variables consumed as rgb(var(--x) / a). */
export const rgbChannels = ({ r, g, b }: Rgb): string =>
  `${Math.round(r)} ${Math.round(g)} ${Math.round(b)}`;

export function relativeLuminance({ r, g, b }: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const hh = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return { r: f(hh + 1 / 3) * 255, g: f(hh) * 255, b: f(hh - 1 / 3) * 255 };
}

/**
 * Nudges a colour's lightness (keeping hue/saturation) until it reaches `min` contrast
 * against `bg`. Darkens on light backgrounds, lightens on dark ones.
 */
export function ensureContrast(color: Rgb, bg: Rgb, min: number): Rgb {
  if (contrastRatio(color, bg) >= min) return color;
  const { h, s, l } = rgbToHsl(color);
  const towardsDark = relativeLuminance(bg) > 0.5;
  for (let i = 1; i <= 100; i++) {
    const nl = towardsDark ? l - (l * i) / 100 : l + ((1 - l) * i) / 100;
    const c = hslToRgb(h, s, nl);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return towardsDark ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
}

export const shiftHue = (c: Rgb, deg: number): Rgb => {
  const { h, s, l } = rgbToHsl(c);
  return hslToRgb(h + deg, s, l);
};

/** Picks whichever of the candidates has the best worst-case contrast across all backgrounds. */
export function bestForeground(backgrounds: Rgb[], candidates: Rgb[]): Rgb {
  let best = candidates[0]!;
  let bestScore = -1;
  for (const c of candidates) {
    const score = Math.min(...backgrounds.map((b) => contrastRatio(c, b)));
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Picks a representative, reasonably vivid colour from RGBA pixel data (e.g. a downscaled
 * album cover). Weights saturated mid-tone pixels so artwork with dark borders or white
 * backgrounds still yields a pleasant colour. Returns null for empty/transparent input.
 */
export function dominantColorFromPixels(data: Uint8ClampedArray | number[]): Rgb | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3]! / 255;
    if (a < 0.5) continue;
    const px = { r: data[i]!, g: data[i + 1]!, b: data[i + 2]! };
    const { s, l } = rgbToHsl(px);
    const weight = a * (0.15 + s) * (1 - Math.abs(l - 0.5) * 1.6);
    if (weight <= 0) continue;
    r += px.r * weight;
    g += px.g * weight;
    b += px.b * weight;
    total += weight;
  }
  if (total === 0) return null;
  return { r: r / total, g: g / total, b: b / total };
}
