import { usePlayerStore } from './player-store';

export interface Shortcut {
  keys: string;
  label: string;
}

/** Shown in the keyboard-shortcuts dialog. */
export const SHORTCUTS: Shortcut[] = [
  { keys: 'Space', label: 'Play / pause' },
  { keys: 'Shift + →', label: 'Next track' },
  { keys: 'Shift + ←', label: 'Previous track' },
  { keys: '→ / ←', label: 'Seek forward / back 10 seconds' },
  { keys: 'Shift + ↑ / ↓', label: 'Volume up / down' },
  { keys: 'M', label: 'Mute / unmute' },
  { keys: 'S', label: 'Shuffle on / off' },
  { keys: 'R', label: 'Change repeat mode' },
  { keys: '/', label: 'Search' },
  { keys: '?', label: 'Show keyboard shortcuts' },
];

/** Don't steal keys from text fields, sliders, menus, buttons with their own key handling, etc. */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return !!t.closest(
    '[role="slider"],[role="menu"],[role="listbox"],[role="combobox"],[role="dialog"] input',
  );
}

export interface ShortcutHandlers {
  onSearch(): void;
  onHelp(): void;
}

/** Global player shortcuts. Returns a cleanup. */
export function startShortcuts(h: ShortcutHandlers): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target))
      return;
    const p = usePlayerStore.getState();
    const onButton =
      e.target instanceof HTMLElement &&
      !!e.target.closest('button,a,[role="button"],[role="tab"],[role="option"]');
    let handled = true;
    switch (e.key) {
      case ' ':
        if (onButton) return; // Space activates the focused button instead
        p.toggle();
        break;
      case 'ArrowRight':
        if (e.shiftKey) p.next();
        else if (!onButton) p.seekBy(10_000);
        else handled = false;
        break;
      case 'ArrowLeft':
        if (e.shiftKey) p.previous();
        else if (!onButton) p.seekBy(-10_000);
        else handled = false;
        break;
      case 'ArrowUp':
        if (e.shiftKey) p.setVolume(p.volume + 0.1);
        else handled = false;
        break;
      case 'ArrowDown':
        if (e.shiftKey) p.setVolume(p.volume - 0.1);
        else handled = false;
        break;
      case 'm':
      case 'M':
        p.toggleMute();
        break;
      case 's':
      case 'S':
        p.toggleShuffle();
        break;
      case 'r':
      case 'R':
        p.cycleRepeat();
        break;
      case '/':
        h.onSearch();
        break;
      case '?':
        h.onHelp();
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
