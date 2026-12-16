import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUi } from '@/stores/ui';
import { SHORTCUTS } from '../shortcuts';

export function ShortcutsDialog() {
  const open = useUi((s) => s.shortcutsOpen);
  const setOpen = useUi((s) => s.setShortcutsOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">Keyboard shortcuts</DialogTitle>
          <DialogDescription className="text-sm text-muted">
            Media keys and lock-screen controls work too.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="contents">
              <dt>
                <kbd className="rounded-md bg-foreground/10 px-2 py-0.5 font-sans text-xs font-semibold">
                  {s.keys}
                </kbd>
              </dt>
              <dd className="text-muted">{s.label}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
