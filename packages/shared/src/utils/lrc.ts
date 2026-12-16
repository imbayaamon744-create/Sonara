import type { LyricLine } from '../types/social.js';

const TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET = /^\[offset:\s*([+-]?\d+)\s*\]/i;

/**
 * Parses LRC text into time-sorted lines. Supports several time tags per line
 * (`[00:12.00][01:30.50]chorus`), 2- or 3-digit fractions and the `[offset:±ms]` header.
 * Metadata tags (`[ar:…]`) and lines without a time tag are ignored.
 */
export function parseLrc(text: string): LyricLine[] {
  let offset = 0;
  const out: LyricLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const off = OFFSET.exec(line);
    if (off) {
      offset = Number(off[1]);
      continue;
    }
    const times: number[] = [];
    let last = 0;
    TAG.lastIndex = 0;
    for (let m = TAG.exec(line); m; m = TAG.exec(line)) {
      if (m.index !== last) break; // tags must be a prefix
      const frac = m[3] ?? '0';
      const ms =
        frac.length === 1
          ? Number(frac) * 100
          : frac.length === 2
            ? Number(frac) * 10
            : Number(frac);
      times.push(Number(m[1]) * 60_000 + Number(m[2]) * 1000 + ms);
      last = TAG.lastIndex;
    }
    if (!times.length) continue;
    const words = line.slice(last).trim();
    // LRC offset: positive values make lyrics appear sooner.
    for (const t of times) out.push({ timeMs: Math.max(0, t - offset), text: words });
  }
  return out.sort((a, b) => a.timeMs - b.timeMs);
}

/** Index of the line being sung at `positionMs` (-1 before the first line). Binary search. */
export function activeLyricIndex(lines: readonly LyricLine[], positionMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.timeMs <= positionMs) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
