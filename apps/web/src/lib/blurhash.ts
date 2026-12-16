import { decode, isBlurhashValid } from 'blurhash';

const cache = new Map<string, string | undefined>();
const SIZE = 16; // decoded pixels; the browser scales the soft image up

/**
 * BlurHash → small PNG data URL for an artwork placeholder. Memoised; returns undefined when
 * the hash is missing/invalid or canvas isn't available (old browsers, tests).
 */
export function blurhashToDataUrl(hash: string | null | undefined): string | undefined {
  if (!hash) return undefined;
  if (cache.has(hash)) return cache.get(hash);
  let url: string | undefined;
  try {
    if (isBlurhashValid(hash).result && typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(SIZE, SIZE);
        img.data.set(decode(hash, SIZE, SIZE));
        ctx.putImageData(img, 0, 0);
        url = canvas.toDataURL('image/png');
      }
    }
  } catch {
    url = undefined;
  }
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(hash, url);
  return url;
}
