import { zodResolver } from '@hookform/resolvers/zod';
import type { PlaylistDetail, PlaylistSummary } from '@sonara/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TextField } from '@/components/ui/text-field';
import { catalogKeys } from '@/features/catalog/api';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';

const detailsSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Give your playlist a name')
    .max(100, 'Keep it under 100 characters'),
  description: z.string().trim().max(300, 'Keep it under 300 characters'),
});
type Details = z.infer<typeof detailsSchema>;

export function EditDetailsDialog({
  playlist,
  open,
  onOpenChange,
}: {
  playlist: PlaylistDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const form = useForm<Details>({
    resolver: zodResolver(detailsSchema),
    values: { title: playlist.title, description: playlist.description ?? '' },
  });
  const save = useMutation({
    mutationFn: (d: Details) =>
      libraryApi.updatePlaylist(playlist.id, {
        title: d.title,
        description: d.description || null,
      }),
    onSuccess: (p: PlaylistSummary) => {
      qc.setQueryData<PlaylistDetail>(catalogKeys.playlist(playlist.id), (old) =>
        old ? { ...old, ...p } : old,
      );
      void qc.invalidateQueries({ queryKey: libraryKeys.summary });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Couldn’t save changes.'),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">Edit details</DialogTitle>
          <DialogDescription className="text-sm text-muted">
            Name and description are visible to anyone who can see this playlist.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={form.handleSubmit((d) => save.mutate(d))}
          className="flex flex-col gap-4"
        >
          <TextField
            label="Name"
            autoComplete="off"
            error={form.formState.errors.title?.message}
            {...form.register('title')}
          />
          <TextField
            label="Description"
            autoComplete="off"
            placeholder="Add an optional description"
            error={form.formState.errors.description?.message}
            {...form.register('description')}
          />
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeletePlaylistDialog({
  playlist,
  open,
  onOpenChange,
}: {
  playlist: Pick<PlaylistSummary, 'id' | 'title'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = useMutation({
    mutationFn: () => libraryApi.deletePlaylist(playlist.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: libraryKeys.summary });
      qc.removeQueries({ queryKey: catalogKeys.playlist(playlist.id) });
      onOpenChange(false);
      toast.success(`Deleted “${playlist.title}”`);
      navigate('/library');
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Couldn’t delete the playlist.'),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            Delete from Your Library?
          </DialogTitle>
          <DialogDescription className="text-sm text-muted">
            This will delete <strong className="text-foreground">{playlist.title}</strong> for
            everyone. You can’t undo this.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={del.isPending} onClick={() => del.mutate()}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
