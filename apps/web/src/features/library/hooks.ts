import type { ContainsResponse, LibraryResponse, PlaylistSummary } from '@sonara/shared';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';
import { catalogKeys } from '@/features/catalog/api';
import { libraryApi, libraryKeys, type SavedKind } from './api';

const CHUNK = 50;

/** Stable (module-level) so TanStack Query can memoise the combined result. */
function combineSaved(results: { data?: ContainsResponse }[]): ReadonlySet<string> {
  const set = new Set<string>();
  for (const r of results)
    for (const [id, yes] of Object.entries(r.data ?? {})) if (yes) set.add(id);
  return set;
}

export function useLibrary() {
  return useQuery({
    queryKey: libraryKeys.summary,
    queryFn: libraryApi.summary,
    staleTime: 30_000,
  });
}

/** Set of ids (among `ids`) that are saved. Batched 50 at a time, cached per batch. */
export function useSavedSet(kind: SavedKind, ids: readonly string[]): ReadonlySet<string> {
  const chunks = useMemo(() => {
    const unique = [...new Set(ids)].sort();
    const out: string[][] = [];
    for (let i = 0; i < unique.length; i += CHUNK) out.push(unique.slice(i, i + CHUNK));
    return out;
  }, [ids]);
  return useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: libraryKeys.containsIds(kind, chunk),
      queryFn: () => libraryApi.contains(kind, chunk),
      staleTime: 60_000,
    })),
    combine: combineSaved,
  });
}

export function useIsSaved(kind: SavedKind, id: string | null | undefined): boolean {
  const ids = useMemo(() => (id ? [id] : []), [id]);
  return useSavedSet(kind, ids).has(id ?? '');
}

/** Optimistically flips `id` in every cached "contains" batch for `kind`. */
function patchContains(qc: QueryClient, kind: SavedKind, id: string, saved: boolean): void {
  for (const [key, data] of qc.getQueriesData<ContainsResponse>({
    queryKey: libraryKeys.contains(kind),
  })) {
    if (data && id in data) qc.setQueryData<ContainsResponse>(key, { ...data, [id]: saved });
  }
}

const SAVED_MESSAGES: Record<SavedKind, [string, string]> = {
  track: ['Added to Liked Songs', 'Removed from Liked Songs'],
  album: ['Saved to Your Library', 'Removed from Your Library'],
  artist: ['Following', 'Unfollowed'],
  playlist: ['Saved to Your Library', 'Removed from Your Library'],
};

/** Save / unsave (like, follow…) with an optimistic UI and a rollback on failure. */
export function useToggleSaved(kind: SavedKind) {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ id, save }: { id: string; save: boolean }) =>
      save ? libraryApi.save(kind, id) : libraryApi.unsave(kind, id),
    onMutate: ({ id, save }) => {
      patchContains(qc, kind, id, save);
      // A single-id query may not exist yet (e.g. first toggle on a page).
      const single = libraryKeys.containsIds(kind, [id]);
      qc.setQueryData<ContainsResponse>(single, {
        ...(qc.getQueryData<ContainsResponse>(single) ?? {}),
        [id]: save,
      });
    },
    onError: (e, { id, save }) => {
      patchContains(qc, kind, id, !save);
      qc.setQueryData<ContainsResponse>(libraryKeys.containsIds(kind, [id]), { [id]: !save });
      toast.error(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    },
    onSuccess: (_d, { save }) => {
      toast.success(SAVED_MESSAGES[kind][save ? 0 : 1]);
      void qc.invalidateQueries({ queryKey: libraryKeys.summary });
      if (kind === 'track') void qc.invalidateQueries({ queryKey: libraryKeys.likes });
    },
  });
  return useCallback(
    (id: string, currentlySaved: boolean) => mutation.mutate({ id, save: !currentlySaved }),
    [mutation],
  );
}

/** Playlists the user can add tracks to (their own). */
export function useEditablePlaylists(): PlaylistSummary[] {
  const { data } = useLibrary();
  return useMemo(() => (data?.playlists ?? []).filter((p) => p.owned), [data]);
}

export function useCreatePlaylist() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: libraryApi.createPlaylist,
    onSuccess: (p, vars) => {
      void qc.invalidateQueries({ queryKey: libraryKeys.summary });
      if (!vars.trackIds?.length) navigate(`/playlist/${p.id}`);
      else toast.success(`Created “${p.title}”`);
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Couldn’t create the playlist.'),
  });
}

export function useAddToPlaylist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      playlist,
      trackIds,
    }: {
      playlist: Pick<PlaylistSummary, 'id' | 'title'>;
      trackIds: string[];
    }) => libraryApi.addTracks(playlist.id, { trackIds, skipDuplicates: true }),
    onSuccess: ({ added }, { playlist, trackIds }) => {
      void qc.invalidateQueries({ queryKey: catalogKeys.playlist(playlist.id) });
      void qc.invalidateQueries({ queryKey: libraryKeys.summary });
      if (added === 0) toast(`Already in “${playlist.title}”`);
      else
        toast.success(
          trackIds.length > 1
            ? `Added ${added} songs to “${playlist.title}”`
            : `Added to “${playlist.title}”`,
        );
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Couldn’t add to the playlist.'),
  });
}

/** Optimistically patch the library summary (used by playlist edits). */
export function patchLibrary(qc: QueryClient, fn: (lib: LibraryResponse) => LibraryResponse): void {
  const lib = qc.getQueryData<LibraryResponse>(libraryKeys.summary);
  if (lib) qc.setQueryData(libraryKeys.summary, fn(lib));
}
