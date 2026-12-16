import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface RecentSearch {
  type: 'query' | 'track' | 'artist' | 'album' | 'playlist';
  /** Entity id, or the query text for type "query". */
  id: string;
  label: string;
  sublabel?: string | null;
  imageUrl?: string | null;
}

const MAX = 10;

interface RecentState {
  items: RecentSearch[];
  add: (item: RecentSearch) => void;
  remove: (item: Pick<RecentSearch, 'type' | 'id'>) => void;
  clear: () => void;
}

const same = (a: Pick<RecentSearch, 'type' | 'id'>, b: Pick<RecentSearch, 'type' | 'id'>) =>
  a.type === b.type &&
  (a.type === 'query' ? a.id.toLowerCase() === b.id.toLowerCase() : a.id === b.id);

/** Recent searches stay on this device only (never sent to the server). */
export const useRecentSearches = create<RecentState>()(
  persist(
    (set) => ({
      items: [],
      add: (item) =>
        set((s) => ({ items: [item, ...s.items.filter((x) => !same(x, item))].slice(0, MAX) })),
      remove: (item) => set((s) => ({ items: s.items.filter((x) => !same(x, item)) })),
      clear: () => set({ items: [] }),
    }),
    { name: 'sonara:recent-searches', version: 1 },
  ),
);

export function hrefFor(item: Pick<RecentSearch, 'type' | 'id'>): string {
  switch (item.type) {
    case 'query':
      return `/search?q=${encodeURIComponent(item.id)}`;
    case 'track':
      return `/track/${item.id}`;
    default:
      return `/${item.type}/${item.id}`;
  }
}
