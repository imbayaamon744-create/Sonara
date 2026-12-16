import { describe, expect, it } from 'vitest';
import { activeLyricIndex, parseLrc } from './lrc.js';

describe('parseLrc', () => {
  it('parses times, multiple tags, metadata and offsets', () => {
    const lines = parseLrc(
      [
        '[ar:Someone]',
        '[offset:+500]',
        '[00:01.00]Hello',
        '[00:05.5][00:10.250]Chorus',
        'no tag',
        '[00:03.20]',
      ].join('\n'),
    );
    expect(lines).toEqual([
      { timeMs: 500, text: 'Hello' },
      { timeMs: 2700, text: '' },
      { timeMs: 5000, text: 'Chorus' },
      { timeMs: 9750, text: 'Chorus' },
    ]);
  });

  it('finds the active line', () => {
    const lines = parseLrc('[00:01.00]a\n[00:02.00]b\n[00:03.00]c');
    expect(activeLyricIndex(lines, 0)).toBe(-1);
    expect(activeLyricIndex(lines, 1000)).toBe(0);
    expect(activeLyricIndex(lines, 2500)).toBe(1);
    expect(activeLyricIndex(lines, 99_000)).toBe(2);
    expect(activeLyricIndex([], 5)).toBe(-1);
  });
});
