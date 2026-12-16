/**
 * Builds responsive `srcSet`s for provider CDNs that encode the size in the URL, so small
 * cards don't download 1000px covers. Unknown hosts get no srcSet (the original URL is used).
 */
const DEEZER = /\/(\d{2,4})x\1-/; // …/images/cover/<hash>/1000x1000-000000-80-0-0.jpg
const AUDIUS = /\/(150x150|480x480|1000x1000)\.jpg$/;
const COVER_ART = /\/front-(250|500|1200)$/;

export function artworkSrcSet(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (DEEZER.test(url) && url.includes('dzcdn.net')) {
    return [250, 500, 1000].map((w) => `${url.replace(DEEZER, `/${w}x${w}-`)} ${w}w`).join(', ');
  }
  if (AUDIUS.test(url)) {
    return [150, 480, 1000].map((w) => `${url.replace(AUDIUS, `/${w}x${w}.jpg`)} ${w}w`).join(', ');
  }
  if (COVER_ART.test(url)) {
    return [250, 500, 1200].map((w) => `${url.replace(COVER_ART, `/front-${w}`)} ${w}w`).join(', ');
  }
  return undefined;
}

/** Typical rendered sizes for card grids and rows. */
export const SIZES = {
  card: '(min-width: 1536px) 12vw, (min-width: 1024px) 16vw, (min-width: 640px) 28vw, 45vw',
  row: '48px',
  hero: '(min-width: 768px) 232px, 60vw',
} as const;
