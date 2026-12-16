import { describe, expect, it } from 'vitest';
import { initials } from './initials';

describe('initials', () => {
  it('uses first and last word', () => {
    expect(initials('Nova Lane')).toBe('NL');
    expect(initials('  marisol  ')).toBe('M');
    expect(initials('Juno Q. Reyes')).toBe('JR');
    expect(initials('')).toBe('?');
  });
});
