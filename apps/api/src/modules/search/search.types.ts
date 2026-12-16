import type { SearchResults, SearchSuggestion, SearchType } from '@sonara/shared';

export const SEARCH_SERVICE = Symbol('SEARCH_SERVICE');

export interface SearchOptions {
  type: SearchType;
  limit: number;
  offset: number;
  viewerId?: string;
}

/**
 * Search backend contract. The default implementation uses Postgres pg_trgm; a Meilisearch
 * implementation can be swapped in by providing a different class for SEARCH_SERVICE.
 */
export interface SearchService {
  search(query: string, opts: SearchOptions): Promise<SearchResults>;
  suggest(query: string, viewerId?: string): Promise<SearchSuggestion[]>;
}

/** Escapes LIKE wildcards so user input is matched literally. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Lower-cased, whitespace-collapsed query (cache keys, import de-duplication). */
export const normalizeQuery = (q: string): string =>
  q.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 100);
