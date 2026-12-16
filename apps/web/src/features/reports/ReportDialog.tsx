import { REPORT_REASONS, type CreateReportInput } from '@sonara/shared';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useReport, type ReportTarget } from './report-store';

type Reason = (typeof REPORT_REASONS)[number];

export function ReportDialog() {
  const target = useReport((s) => s.target);
  const close = useReport((s) => s.close);
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        {/* Keyed so each report starts with a clean form. */}
        {target && (
          <ReportForm key={`${target.type}:${target.id}`} target={target} onDone={close} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReportForm({ target, onDone }: { target: ReportTarget; onDone: () => void }) {
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState('');
  const send = useMutation({
    mutationFn: (body: CreateReportInput) =>
      api<{ received: true }>('/api/reports', { method: 'POST', body }),
    onSuccess: () => {
      toast.success('Thanks — our team will take a look.');
      onDone();
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Couldn’t send the report. Try again.'),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!reason) return;
    send.mutate({
      targetType: target.type,
      targetId: target.id,
      reason,
      details: details.trim() || undefined,
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Report “{target.label}”</DialogTitle>
        <DialogDescription>Tell us what’s wrong. Reports are private.</DialogDescription>
      </DialogHeader>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-sm font-semibold">Reason</legend>
        {REPORT_REASONS.map((r) => (
          <label
            key={r}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 can-hover:hover:bg-foreground/5"
          >
            <input
              type="radio"
              name="reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="size-4 accent-[rgb(var(--accent-text))]"
            />
            <span className="text-sm">{r}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-details" className="text-sm font-semibold">
          Details (optional)
        </label>
        <textarea
          id="report-details"
          value={details}
          maxLength={1000}
          rows={3}
          onChange={(e) => setDetails(e.target.value)}
          className="rounded-lg border border-foreground/15 bg-elevated px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!reason || send.isPending}>
          Send report
        </Button>
      </DialogFooter>
    </form>
  );
}
