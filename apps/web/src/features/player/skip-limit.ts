import { toast } from '@/lib/toast';

/** Free plan: a handful of manual skips per rolling hour. Premium is unlimited. */
export const FREE_SKIPS_PER_HOUR = 6;
const HOUR = 3_600_000;
const KEY = 'sonara:skips';

function load(now: number): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((t): t is number => typeof t === 'number' && now - t < HOUR && t <= now)
      : [];
  } catch {
    return [];
  }
}

/** Skips left this hour on the Free plan (for UI hints). */
export function freeSkipsLeft(now = Date.now()): number {
  return Math.max(0, FREE_SKIPS_PER_HOUR - load(now).length);
}

/**
 * Records a manual skip. Returns false (and tells the listener why) when a Free account
 * has used up this hour's skips. Counted per device — a soft limit, like the plan perk it is.
 */
export function takeSkip(plan: 'FREE' | 'PREMIUM', now = Date.now()): boolean {
  if (plan === 'PREMIUM') return true;
  const skips = load(now);
  if (skips.length >= FREE_SKIPS_PER_HOUR) {
    const mins = Math.max(1, Math.ceil((skips[0]! + HOUR - now) / 60_000));
    toast.info(
      `You’ve used your ${FREE_SKIPS_PER_HOUR} skips for this hour. More in ${mins} min — or go Premium for unlimited skips.`,
    );
    return false;
  }
  skips.push(now);
  try {
    localStorage.setItem(KEY, JSON.stringify(skips));
  } catch {
    /* storage full or blocked: allow the skip anyway */
  }
  return true;
}
