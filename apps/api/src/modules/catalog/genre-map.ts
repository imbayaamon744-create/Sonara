import { GENRES, type GenreSlug } from '@sonara/shared';

export interface GenreSources {
  /** Browse tile colour. */
  color: string;
  /** Deezer chart genre id (https://api.deezer.com/genre). */
  deezerChart?: number;
  /** Deezer track search used when there is no dedicated chart. */
  deezerSearch?: string;
  /** Audius genre names (exact, case-sensitive). */
  audius?: string[];
  /** Jamendo tags. */
  jamendo?: string[];
}

/** How each canonical genre is sourced from the unauthenticated providers. */
export const GENRE_SOURCES: Record<GenreSlug, GenreSources> = {
  pop: { color: '#EC4899', deezerChart: 132, audius: ['Pop'], jamendo: ['pop'] },
  'hip-hop': { color: '#F59E0B', deezerChart: 116, audius: ['Hip-Hop/Rap'], jamendo: ['hiphop'] },
  rnb: { color: '#8B5CF6', deezerChart: 165, audius: ['R&B/Soul'], jamendo: ['rnb'] },
  rock: { color: '#EF4444', deezerChart: 152, audius: ['Rock'], jamendo: ['rock'] },
  indie: { color: '#14B8A6', deezerChart: 85, audius: ['Alternative'], jamendo: ['indie'] },
  electronic: {
    color: '#06B6D4',
    deezerChart: 106,
    audius: ['Electronic'],
    jamendo: ['electronic'],
  },
  dance: {
    color: '#D946EF',
    deezerChart: 113,
    audius: ['Moombahton', 'Jersey Club'],
    jamendo: ['dance'],
  },
  house: {
    color: '#6366F1',
    deezerSearch: 'deep house',
    audius: ['House', 'Deep House', 'Tech House'],
    jamendo: ['house'],
  },
  techno: { color: '#64748B', deezerSearch: 'techno', audius: ['Techno'], jamendo: ['techno'] },
  jazz: { color: '#B45309', deezerChart: 129, audius: ['Jazz'], jamendo: ['jazz'] },
  classical: { color: '#A16207', deezerChart: 98, audius: ['Classical'], jamendo: ['classical'] },
  soul: { color: '#BE185D', deezerChart: 169, audius: ['R&B/Soul'], jamendo: ['soul'] },
  funk: { color: '#EA580C', deezerSearch: 'funk', audius: ['Funk', 'Disco'], jamendo: ['funk'] },
  reggae: {
    color: '#16A34A',
    deezerChart: 144,
    audius: ['Reggae', 'Dancehall'],
    jamendo: ['reggae'],
  },
  afrobeats: { color: '#CA8A04', deezerChart: 2, audius: ['World'], jamendo: ['afrobeat'] },
  latin: { color: '#DC2626', deezerChart: 197, audius: ['Latin'], jamendo: ['latin'] },
  country: { color: '#92400E', deezerSearch: 'country', audius: ['Country'], jamendo: ['country'] },
  folk: { color: '#65A30D', deezerChart: 466, audius: ['Folk', 'Acoustic'], jamendo: ['folk'] },
  metal: { color: '#1F2937', deezerChart: 464, audius: ['Metal'], jamendo: ['metal'] },
  blues: { color: '#1D4ED8', deezerChart: 153, audius: ['Blues'], jamendo: ['blues'] },
  ambient: {
    color: '#0EA5E9',
    deezerSearch: 'ambient',
    audius: ['Ambient', 'Downtempo'],
    jamendo: ['ambient'],
  },
  lofi: { color: '#A78BFA', deezerSearch: 'lofi', audius: ['Lo-Fi'], jamendo: ['lofi'] },
  soundtrack: {
    color: '#0F766E',
    deezerChart: 173,
    audius: ['Soundtrack'],
    jamendo: ['soundtrack'],
  },
  'k-pop': { color: '#F472B6', deezerSearch: 'k-pop', jamendo: ['kpop'] },
};

export const genreName = (slug: GenreSlug): string =>
  GENRES.find((g) => g.slug === slug)?.name ?? slug;
