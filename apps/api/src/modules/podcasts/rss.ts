import { XMLParser } from 'fast-xml-parser';
import sanitizeHtml from 'sanitize-html';

export interface ParsedEpisode {
  guid: string;
  title: string;
  /** Sanitised HTML. */
  description: string | null;
  audioUrl: string;
  durationMs: number | null;
  imageUrl: string | null;
  publishedAt: Date | null;
  explicit: boolean;
}

export interface ParsedFeed {
  title: string;
  publisher: string;
  description: string | null;
  imageUrl: string | null;
  language: string | null;
  explicit: boolean;
  categories: string[];
  episodes: ParsedEpisode[];
}

export const MAX_EPISODES = 150;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  // Keep tags like <itunes:image> addressable as 'itunes:image'.
  removeNSPrefix: false,
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  parseTagValue: false,
  isArray: (name) => ['item', 'itunes:category', 'category'].includes(name),
});

/** Allowlist for show notes: paragraphs, emphasis, lists and links only. */
export function sanitizeNotes(html: string | null | undefined): string | null {
  if (!html) return null;
  const clean = sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'b', 'strong', 'i', 'em', 'ul', 'ol', 'li', 'a', 'blockquote'],
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        target: '_blank',
        rel: 'noopener noreferrer nofollow',
      }),
    },
  }).trim();
  return clean || null;
}

/** Plain-text excerpt for list rows. */
export function notesExcerpt(html: string | null, max = 220): string | null {
  if (!html) return null;
  const text = sanitizeHtml(html.replace(/<\/(p|li|br)>/gi, ' '), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** iTunes durations: "3600", "61:05", "1:01:05" (sometimes with fractions). */
export function parseDuration(v: unknown): number | null {
  const s = text(v);
  if (!s) return null;
  const parts = s.split(':').map((p) => Number(p));
  if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  const secs = parts.reduce((acc, n) => acc * 60 + n, 0);
  return secs > 0 ? Math.round(secs * 1000) : null;
}

function text(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object' && '#text' in v) return text(v['#text']);
  return null;
}

const attr = (v: unknown, name: string): string | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? text((v as Record<string, unknown>)[`@${name}`])
    : Array.isArray(v)
      ? attr(v[0], name)
      : null;

const isExplicit = (v: unknown) =>
  ['yes', 'true', 'explicit'].includes((text(v) ?? '').toLowerCase());

const httpUrl = (u: string | null): string | null => {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

function categories(v: unknown): string[] {
  const out: string[] = [];
  for (const c of Array.isArray(v) ? v : v ? [v] : []) {
    const name = attr(c, 'text');
    if (name) out.push(name);
  }
  return [...new Set(out)];
}

export function parseFeed(xml: string): ParsedFeed {
  const doc = parser.parse(xml) as { rss?: { channel?: Record<string, unknown> } };
  const ch = doc.rss?.channel;
  if (!ch) throw new Error('Not an RSS feed');
  const title = text(ch.title);
  if (!title) throw new Error('Feed has no title');
  const channelImage =
    httpUrl(attr(ch['itunes:image'], 'href')) ??
    httpUrl(text((ch.image as Record<string, unknown> | undefined)?.url));
  const channelExplicit = isExplicit(ch['itunes:explicit']);

  const items = (Array.isArray(ch.item) ? ch.item : []) as Record<string, unknown>[];
  const episodes: ParsedEpisode[] = [];
  for (const it of items) {
    const enclosure = it.enclosure;
    const audioUrl = httpUrl(attr(enclosure, 'url'));
    const type = attr(enclosure, 'type') ?? '';
    if (
      !audioUrl ||
      (type && !type.startsWith('audio') && !/\.(mp3|m4a|aac|ogg|opus)(\?|$)/i.test(audioUrl))
    )
      continue;
    const epTitle = text(it.title) ?? text(it['itunes:title']);
    if (!epTitle) continue;
    const pub = text(it.pubDate);
    const date = pub ? new Date(pub) : null;
    episodes.push({
      guid: (text(it.guid) ?? audioUrl).slice(0, 500),
      title: epTitle.slice(0, 500),
      description: sanitizeNotes(
        text(it['content:encoded']) ?? text(it.description) ?? text(it['itunes:summary']),
      ),
      audioUrl,
      durationMs: parseDuration(it['itunes:duration']),
      imageUrl: httpUrl(attr(it['itunes:image'], 'href')),
      publishedAt: date && !Number.isNaN(date.getTime()) ? date : null,
      explicit: it['itunes:explicit'] != null ? isExplicit(it['itunes:explicit']) : channelExplicit,
    });
  }
  episodes.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));

  // De-duplicate guids (some feeds repeat items).
  const seen = new Set<string>();
  const unique = episodes.filter((e) => !seen.has(e.guid) && seen.add(e.guid));

  return {
    title: title.slice(0, 300),
    publisher: (text(ch['itunes:author']) ?? text(ch.managingEditor) ?? title).slice(0, 300),
    description: notesExcerpt(text(ch.description) ?? text(ch['itunes:summary']), 2000),
    imageUrl: channelImage,
    language: text(ch.language)?.slice(0, 10) ?? null,
    explicit: channelExplicit,
    categories: categories(ch['itunes:category']).slice(0, 5),
    episodes: unique.slice(0, MAX_EPISODES),
  };
}
