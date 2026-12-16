import { DEFAULT_PREFERENCES, type Preferences } from '@sonara/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';

/** Account-wide preferences (synced across devices). Defaults are shown until loaded. */
export function useAccountPreferences(): Required<Preferences> {
  const { data } = useQuery({
    queryKey: libraryKeys.preferences,
    queryFn: libraryApi.preferences,
    staleTime: 5 * 60_000,
  });
  return data ?? DEFAULT_PREFERENCES;
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: libraryApi.updatePreferences,
    onMutate: (patch) => {
      const prev = qc.getQueryData<Required<Preferences>>(libraryKeys.preferences);
      qc.setQueryData(libraryKeys.preferences, { ...DEFAULT_PREFERENCES, ...prev, ...patch });
      return { prev };
    },
    onError: (e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(libraryKeys.preferences, ctx.prev);
      toast.error(e instanceof ApiError ? e.message : 'Couldn’t save that setting.');
    },
    onSuccess: (prefs) => qc.setQueryData(libraryKeys.preferences, prefs),
  });
}
