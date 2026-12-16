import { fetchJson, RateLimiter } from '../../lib/http.js';

/** Apple's public podcast directory (iTunes Search API) — no key required. */
export interface DirectoryPodcast {
  itunesId: number;
  title: string;
  publisher: string;
  feedUrl: string;
  imageUrl: string | null;
  genres: string[];
}

interface ItunesResult {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  feedUrl?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  genres?: string[];
  kind?: string;
}

interface AppleChart {
  feed?: { results?: { id: string }[] };
}

const limiter = new RateLimiter(10, 60_000); // Apple asks for ~20/min; stay well below.

function toPodcast(r: ItunesResult): DirectoryPodcast | null {
  if (!r.collectionId || !r.collectionName || !r.feedUrl) return null;
  return {
    itunesId: r.collectionId,
    title: r.collectionName,
    publisher: r.artistName ?? r.collectionName,
    feedUrl: r.feedUrl,
    imageUrl: r.artworkUrl600 ?? r.artworkUrl100 ?? null,
    genres: (r.genres ?? []).filter((g) => g !== 'Podcasts'),
  };
}

export async function searchDirectory(
  term: string,
  limit = 20,
  fetchImpl?: typeof fetch,
): Promise<DirectoryPodcast[]> {
  const q = new URLSearchParams({
    media: 'podcast',
    entity: 'podcast',
    term,
    limit: String(limit),
  });
  const res = await fetchJson<{ results?: ItunesResult[] }>(
    `https://itunes.apple.com/search?${q.toString()}`,
    { limiter, retries: 1, fetchImpl },
  );
  return (res.results ?? []).map(toPodcast).filter((p): p is DirectoryPodcast => !!p);
}

export async function lookupDirectory(
  ids: readonly (number | string)[],
  fetchImpl?: typeof fetch,
): Promise<DirectoryPodcast[]> {
  if (!ids.length) return [];
  const res = await fetchJson<{ results?: ItunesResult[] }>(
    `https://itunes.apple.com/lookup?id=${ids.join(',')}&entity=podcast`,
    { limiter, retries: 1, fetchImpl },
  );
  return (res.results ?? []).map(toPodcast).filter((p): p is DirectoryPodcast => !!p);
}

/** Apple's current top podcasts for a storefront. */
export async function topPodcasts(
  country = 'us',
  limit = 50,
  fetchImpl?: typeof fetch,
): Promise<DirectoryPodcast[]> {
  const chart = await fetchJson<AppleChart>(
    `https://rss.marketingtools.apple.com/api/v2/${country}/podcasts/top/${limit}/podcasts.json`,
    { retries: 1, fetchImpl },
  );
  const ids = (chart.feed?.results ?? []).map((r) => r.id);
  const out: DirectoryPodcast[] = [];
  for (let i = 0; i < ids.length; i += 50)
    out.push(...(await lookupDirectory(ids.slice(i, i + 50), fetchImpl)));
  return out;
}
