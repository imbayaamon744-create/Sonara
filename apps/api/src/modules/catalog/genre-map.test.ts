import { GENRES } from '@sonara/shared';
import { describe, expect, it } from 'vitest';
import { GENRE_SOURCES } from './genre-map.js';

describe('GENRE_SOURCES', () => {
  it('covers every canonical genre with at least one keyless source', () => {
    for (const g of GENRES) {
      const s = GENRE_SOURCES[g.slug];
      expect(s, g.slug).toBeDefined();
      expect(!!(s.deezerChart ?? s.deezerSearch) || !!s.audius?.length, g.slug).toBe(true);
      expect(s.color).toMatch(/^#[0-9A-F]{6}$/i);
    }
    expect(GENRES.length).toBeGreaterThanOrEqual(20);
  });
});
