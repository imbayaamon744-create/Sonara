import { sleep } from './concurrency.js';

/** Sliding-window rate limiter: at most `max` acquisitions per `windowMs`. */
export class RateLimiter {
  private readonly stamps: number[] = [];
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  acquire(): Promise<void> {
    const run = async (): Promise<void> => {
      for (;;) {
        const t = this.now();
        while (this.stamps.length && t - (this.stamps[0] ?? 0) >= this.windowMs)
          this.stamps.shift();
        if (this.stamps.length < this.max) {
          this.stamps.push(t);
          return;
        }
        await sleep(this.windowMs - (t - (this.stamps[0] ?? t)) + 5);
      }
    };
    // Serialise acquisitions so concurrent callers queue fairly.
    const p = this.chain.then(run);
    this.chain = p.catch(() => undefined);
    return p;
  }
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface FetchJsonOptions {
  limiter?: RateLimiter;
  retries?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Treat a 200 response body as retryable (e.g. Deezer's in-body quota errors). */
  isRetryableBody?: (body: unknown) => boolean;
  fetchImpl?: typeof fetch;
  /** Base delay for exponential backoff. */
  backoffMs?: number;
}

export const DEFAULT_USER_AGENT = 'Sonara/0.1 (+https://github.com/sonara)';

/** GET JSON with timeout, rate limiting and exponential backoff on 429/5xx/network errors. */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const {
    limiter,
    retries = 3,
    timeoutMs = 12_000,
    headers = {},
    isRetryableBody,
    fetchImpl = fetch,
    backoffMs = 500,
  } = opts;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const jitter = Math.random() * backoffMs;
      await sleep(backoffMs * 2 ** (attempt - 1) + jitter);
    }
    await limiter?.acquire();
    try {
      const res = await fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': DEFAULT_USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        lastError = new HttpError(`HTTP ${res.status}`, res.status, url);
        continue;
      }
      if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status, url);
      const body = (await res.json()) as T;
      if (isRetryableBody?.(body)) {
        lastError = new HttpError('Retryable error in response body', 200, url);
        continue;
      }
      return body;
    } catch (err) {
      if (
        err instanceof HttpError &&
        err.status < 500 &&
        err.status !== 429 &&
        err.status !== 200
      ) {
        throw err;
      }
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Request failed: ${url}`);
}
