import { describe, expect, it } from 'vitest';
import { formatDuration, normalizeIsrc, slugify } from './format.js';

describe('formatDuration', () => {
  it('formats minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(61_000)).toBe('1:01');
    expect(formatDuration(599_999)).toBe('9:59');
  });
  it('formats hours', () => {
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });
  it('handles invalid input', () => {
    expect(formatDuration(-5)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
  });
});

describe('normalizeIsrc', () => {
  it('normalises valid codes', () => {
    expect(normalizeIsrc('us-rc1-76-07839')).toBe('USRC17607839');
  });
  it('rejects invalid codes', () => {
    expect(normalizeIsrc('nope')).toBeNull();
    expect(normalizeIsrc(undefined)).toBeNull();
  });
});

describe('slugify', () => {
  it('creates url-safe slugs', () => {
    expect(slugify('R&B Classics')).toBe('r-and-b-classics');
    expect(slugify('  Beyoncé — Live!  ')).toBe('beyonce-live');
  });
});
