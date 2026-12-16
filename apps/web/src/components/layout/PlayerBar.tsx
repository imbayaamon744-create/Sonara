import { PanelRight } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { useUi } from '@/stores/ui';

/** Persistent bottom player. Playback controls arrive in the Player phase. */
export function PlayerBar() {
  const panelOpen = useUi((s) => s.rightPanelOpen);
  const togglePanel = useUi((s) => s.toggleRightPanel);
  return (
    <section
      aria-label="Player"
      className="glass fixed inset-x-0 bottom-[calc(var(--mobile-tabs-height)+env(safe-area-inset-bottom))] z-20 mx-2 mb-2 flex h-14 items-center gap-4 rounded-xl px-4 text-sm text-muted md:static md:mx-0 md:mb-0 md:h-[var(--player-height)] md:rounded-none md:border-x-0 md:border-b-0 md:bg-background md:pb-safe-b md:backdrop-filter-none"
    >
      <span className="flex-1">Nothing playing yet</span>
      <IconButton
        label="Now playing view"
        icon={<PanelRight />}
        size="sm"
        active={panelOpen}
        aria-controls="now-playing-panel"
        onClick={togglePanel}
        className="hidden xl:inline-flex"
      />
    </section>
  );
}
