/** Canonical genre slugs used across the seed, browse pages and recommendations. */
export const GENRES = [
  { slug: 'pop', name: 'Pop' },
  { slug: 'hip-hop', name: 'Hip-Hop' },
  { slug: 'rnb', name: 'R&B' },
  { slug: 'rock', name: 'Rock' },
  { slug: 'indie', name: 'Indie' },
  { slug: 'electronic', name: 'Electronic' },
  { slug: 'dance', name: 'Dance' },
  { slug: 'house', name: 'House' },
  { slug: 'techno', name: 'Techno' },
  { slug: 'jazz', name: 'Jazz' },
  { slug: 'classical', name: 'Classical' },
  { slug: 'soul', name: 'Soul' },
  { slug: 'funk', name: 'Funk' },
  { slug: 'reggae', name: 'Reggae' },
  { slug: 'afrobeats', name: 'Afrobeats' },
  { slug: 'latin', name: 'Latin' },
  { slug: 'country', name: 'Country' },
  { slug: 'folk', name: 'Folk' },
  { slug: 'metal', name: 'Metal' },
  { slug: 'blues', name: 'Blues' },
  { slug: 'ambient', name: 'Ambient' },
  { slug: 'lofi', name: 'Lo-fi' },
  { slug: 'soundtrack', name: 'Soundtrack' },
  { slug: 'k-pop', name: 'K-Pop' },
] as const;

export type GenreSlug = (typeof GENRES)[number]['slug'];

export const GENRE_SLUGS = GENRES.map((g) => g.slug) as unknown as readonly [
  GenreSlug,
  ...GenreSlug[],
];
