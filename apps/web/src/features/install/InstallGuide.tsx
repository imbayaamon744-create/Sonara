import { Share, SquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useInstall } from './install-store';

/** iPhone/iPad: Safari has no install prompt, so explain Add to Home Screen. */
export function InstallGuide() {
  const open = useInstall((s) => s.guideOpen);
  const setOpen = useInstall((s) => s.setGuideOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Sonara to your Home Screen</DialogTitle>
          <DialogDescription>
            It opens full screen like an app, with lock-screen controls.
          </DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-4 text-sm">
          <li className="flex items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-elevated font-bold">
              1
            </span>
            <span>
              Tap the <Share aria-label="Share" className="inline size-4 align-text-bottom" />{' '}
              <strong>Share</strong> button in Safari’s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-elevated font-bold">
              2
            </span>
            <span>
              Scroll down and choose{' '}
              <SquarePlus aria-hidden className="inline size-4 align-text-bottom" />{' '}
              <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-elevated font-bold">
              3
            </span>
            <span>
              Tap <strong>Add</strong>. Sonara appears on your Home Screen.
            </span>
          </li>
        </ol>
        <DialogFooter>
          <Button onClick={() => setOpen(false)}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
