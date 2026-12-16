import { describe, expect, it } from 'vitest';
import { isrcSchema, paginationQuerySchema, registerSchema } from './index.js';
import { GENRES } from '../constants/index.js';

describe('schemas', () => {
  it('coerces pagination defaults', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(paginationQuerySchema.parse({ limit: '50' }).limit).toBe(50);
    expect(() => paginationQuerySchema.parse({ limit: 500 })).toThrow();
  });

  it('validates registration', () => {
    const ok = registerSchema.safeParse({
      email: 'Me@Example.com',
      password: 'Sup3rSecret!',
      displayName: 'Me',
    });
    expect(ok.success && ok.data.email).toBe('me@example.com');
    expect(
      registerSchema.safeParse({ email: 'x', password: 'short', displayName: '' }).success,
    ).toBe(false);
  });

  it('normalises ISRCs', () => {
    expect(isrcSchema.parse('gb-aye-07-00001')).toBe('GBAYE0700001');
  });

  it('ships at least 20 genres with unique slugs', () => {
    expect(GENRES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(GENRES.map((g) => g.slug)).size).toBe(GENRES.length);
  });
});
