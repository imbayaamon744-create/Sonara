import { toast } from './toast';

/** Absolute URL for an in-app path (respects the deployed origin). */
export const appUrl = (path: string): string => new URL(path, window.location.origin).href;

/**
 * Share via the native share sheet where available (phones), otherwise copy to the clipboard.
 * Feature-detected: older browsers fall back to a selectable prompt.
 */
export async function copyLink(path: string, title?: string): Promise<void> {
  const url = appUrl(path);
  const nav = navigator as Navigator & {
    share?: (d: ShareData) => Promise<void>;
    canShare?: (d: ShareData) => boolean;
  };
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (coarse && typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ url }))) {
    try {
      await nav.share({ url, title });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // user closed the sheet
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Link copied');
  } catch {
    window.prompt('Copy this link', url);
  }
}
