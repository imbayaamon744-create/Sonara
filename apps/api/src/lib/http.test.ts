import { describe, expect, it } from 'vitest';
import { mapLimit } from './concurrency.js';
import { fetchJson, HttpError, RateLimiter } from './http.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('fetchJson', () => {
  it('retries 5xx and 429 with backoff', async () => {
    const statuses = [503, 429, 200];
    let i = 0;
    const fetchImpl = (() => Promise.resolve(json({ ok: true }, statuses[i++]))) as typeof fetch;
    await expect(fetchJson('https://x.test', { fetchImpl, backoffMs: 1 })).resolves.toEqual({
      ok: true,
    });
    expect(i).toBe(3);
  });

  it('does not retry 4xx client errors', async () => {
    let calls = 0;
    const fetchImpl = (() => {
      calls++;
      return Promise.resolve(json({}, 404));
    }) as typeof fetch;
    await expect(fetchJson('https://x.test', { fetchImpl, backoffMs: 1 })).rejects.toBeInstanceOf(
      HttpError,
    );
    expect(calls).toBe(1);
  });

  it('gives up after the retry budget', async () => {
    let calls = 0;
    const fetchImpl = (() => {
      calls++;
      return Promise.reject(new TypeError('network down'));
    }) as typeof fetch;
    await expect(
      fetchJson('https://x.test', { fetchImpl, retries: 2, backoffMs: 1 }),
    ).rejects.toThrow('network down');
    expect(calls).toBe(3);
  });
});

describe('RateLimiter', () => {
  it('never exceeds the configured rate', async () => {
    const limiter = new RateLimiter(3, 100);
    const stamps: number[] = [];
    await Promise.all(
      Array.from({ length: 7 }, async () => {
        await limiter.acquire();
        stamps.push(Date.now());
      }),
    );
    stamps.sort((a, b) => a - b);
    for (let i = 3; i < stamps.length; i++) {
      expect(stamps[i]! - stamps[i - 3]!).toBeGreaterThanOrEqual(95);
    }
  });
});

describe('mapLimit', () => {
  it('preserves order and bounds concurrency', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, n * 3));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(peak).toBe(2);
  });
});
