import { X } from 'lucide-react';
import { AnimatePresence, m } from 'framer-motion';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { useUi } from '@/stores/ui';

/** Collapsible "Now playing" side panel (≥ xl). Content arrives with the player phase. */
export function RightPanel() {
  const open = useUi((s) => s.rightPanelOpen);
  const setOpen = useUi((s) => s.setRightPanelOpen);
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.aside
          key="right-panel"
          id="now-playing-panel"
          aria-label="Now playing details"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: '20rem', opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="hidden shrink-0 overflow-hidden py-2 pr-[max(0.5rem,env(safe-area-inset-right))] xl:block"
        >
          <div className="flex h-full w-[19.5rem] flex-col gap-4 rounded-xl bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Now playing</h2>
              <IconButton
                label="Close Now playing panel"
                icon={<X />}
                size="sm"
                onClick={() => setOpen(false)}
              />
            </div>
            <Skeleton className="aspect-square w-full rounded-xl" />
            <p className="text-sm text-muted">Start playing something to see details here.</p>
          </div>
        </m.aside>
      )}
    </AnimatePresence>
  );
}
