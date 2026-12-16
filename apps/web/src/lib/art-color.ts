import { useEffect, useState } from 'react';
import { dominantColorFromPixels, hslToRgb, rgbChannels, rgbToHsl, type Rgb } from './color';

const cache = new Map<string, Rgb | null>();

/**
 * Samples an image (must be same-origin or CORS-enabled) and returns its dominant colour.
 * Resolves null on any failure (tainted canvas, network, unsupported canvas) — never throws.
 */
export async function extractArtColor(url: string): Promise<Rgb | null> {
  if (cache.has(url)) return cache.get(url) ?? null;
  const result = await new Promise<Rgb | null>((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        resolve(dominantColorFromPixels(ctx.getImageData(0, 0, size, size).data));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  cache.set(url, result);
  return result;
}

/** Tones a colour so it works as a large background behind white (dark) or black (light) text. */
export function toBackdrop(c: Rgb, mode: 'dark' | 'light'): Rgb {
  const { h, s, l } = rgbToHsl(c);
  return mode === 'dark'
    ? hslToRgb(h, Math.min(s, 0.6), Math.min(Math.max(l, 0.18), 0.3))
    : hslToRgb(h, Math.min(s, 0.55), Math.max(Math.min(l, 0.9), 0.82));
}

/** "R G B" channels for --art-color, or null while loading/unavailable. */
export function useArtColor(url: string | null | undefined, mode: 'dark' | 'light'): string | null {
  const [result, setResult] = useState<{ url: string; color: Rgb | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    void extractArtColor(url).then((color) => {
      if (alive) setResult({ url, color });
    });
    return () => {
      alive = false;
    };
  }, [url]);
  // Derive rather than reset: a stale result for a previous URL is simply ignored.
  const color = url && result?.url === url ? result.color : null;
  return color ? rgbChannels(toBackdrop(color, mode)) : null;
}
