import { afterEach, describe, expect, it, vi } from 'vitest';
import { installChunkReload } from './chunk-reload';

function fakeWindow() {
  const target = new EventTarget();
  const store = new Map<string, string>();
  const reload = vi.fn();
  const win = Object.assign(target, {
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    location: { reload },
  }) as unknown as Window;
  return { win, reload };
}

const fire = (win: Window) => {
  const e = new Event('vite:preloadError', { cancelable: true });
  win.dispatchEvent(e);
  return e;
};

afterEach(() => vi.useRealTimers());

describe('installChunkReload', () => {
  it('reloads once on a stale-chunk error, then lets the error surface', () => {
    vi.useFakeTimers();
    const { win, reload } = fakeWindow();
    installChunkReload(win);

    expect(fire(win).defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    expect(fire(win).defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(11_000);
    fire(win);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
