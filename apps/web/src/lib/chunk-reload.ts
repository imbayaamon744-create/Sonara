const KEY = 'sonara:chunk-reload-at';
const MIN_INTERVAL_MS = 10_000;

/**
 * After a deploy, an open tab may request code chunks that no longer exist. Vite reports this
 * as `vite:preloadError`; reload once to pick up the new build instead of showing an error.
 * Guarded so a genuinely broken network can't cause a reload loop.
 */
export function installChunkReload(win: Window = window): void {
  win.addEventListener('vite:preloadError', (event) => {
    const last = readTimestamp(win);
    if (last === null) return; // storage blocked — let the route error UI show
    if (Date.now() - last < MIN_INTERVAL_MS) return; // already tried: let the route error UI show
    try {
      win.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    event.preventDefault();
    win.location.reload();
  });
}

function readTimestamp(win: Window): number | null {
  try {
    return Number(win.sessionStorage.getItem(KEY) ?? 0);
  } catch {
    return null;
  }
}
