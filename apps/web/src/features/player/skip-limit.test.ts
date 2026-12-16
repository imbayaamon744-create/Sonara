import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '@/lib/toast';
import { FREE_SKIPS_PER_HOUR, freeSkipsLeft, takeSkip } from './skip-limit';

describe('free skip limit', () => {
  beforeEach(() => localStorage.clear());

  it('allows six skips an hour on Free, then explains the limit', () => {
    const info = vi.spyOn(toast, 'info').mockReturnValue(1);
    const t0 = 1_000_000_000;
    for (let i = 0; i < FREE_SKIPS_PER_HOUR; i++)
      expect(takeSkip('FREE', t0 + i * 1000)).toBe(true);
    expect(freeSkipsLeft(t0 + 10_000)).toBe(0);
    expect(takeSkip('FREE', t0 + 10_000)).toBe(false);
    expect(info).toHaveBeenCalledWith(expect.stringContaining('More in 60 min'));
    // The oldest skip ages out after an hour.
    expect(takeSkip('FREE', t0 + 3_600_001)).toBe(true);
    info.mockRestore();
  });

  it('never limits Premium', () => {
    for (let i = 0; i < 20; i++) expect(takeSkip('PREMIUM')).toBe(true);
    expect(freeSkipsLeft()).toBe(FREE_SKIPS_PER_HOUR);
  });

  it('survives corrupted storage', () => {
    localStorage.setItem('sonara:skips', '{oops');
    expect(takeSkip('FREE')).toBe(true);
  });
});
