import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { useNavigate } from 'react-router-dom';
import { useUi } from '@/stores/ui';
import { FullScreenPlayer } from './components/FullScreenPlayer';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { startMediaSession } from './media-session-bridge';
import { playerApi } from './player-api';
import { fadeOutCurrent, setSkipGuard, usePlayerStore } from './player-store';
import { takeSkip } from './skip-limit';
import { useSession } from '@/features/auth/hooks';
import { isEpisodeId } from '@/lib/episode-track';
import { claimDownloads } from '@/features/offline/offline-store';
import { setLanguage } from '@/lib/i18n';
import { startQueueSync } from './queue-sync';
import { startShortcuts } from './shortcuts';
import { startSleepTimer } from './sleep-timer';
import { JamDialog } from '@/features/jam/JamDialog';
import { ReportDialog } from '@/features/reports/ReportDialog';
import { resetJam } from '@/features/jam/jam-client';
import { startEpisodeProgressSync } from '@/features/podcasts/episode-progress-sync';
import { startNowPlayingReporter } from '@/features/social/now-playing-reporter';

/**
 * Mounted once inside the signed-in shell: restores the saved queue (paused — playback
 * only ever starts from a user action), keeps it synced, and wires the Media Session,
 * sleep timer, keyboard shortcuts, live "now playing", episode progress and Jam sessions.
 */
export function PlayerRuntime() {
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    playerApi
      .queue()
      .then((saved) => {
        if (alive) usePlayerStore.getState().hydrate(saved);
      })
      .catch(() => undefined);
    const stops = [
      startQueueSync(),
      startMediaSession(),
      startSleepTimer(fadeOutCurrent),
      startNowPlayingReporter(),
      startEpisodeProgressSync(),
      startShortcuts({
        onSearch: () => {
          navigate('/search');
          // Focus after the route renders.
          setTimeout(
            () => document.querySelector<HTMLInputElement>('main [role="combobox"]')?.focus(),
            50,
          );
        },
        onHelp: () => useUi.getState().setShortcutsOpen(true),
      }),
    ];
    return () => {
      alive = false;
      stops.forEach((stop) => stop());
    };
  }, [navigate]);

  // The account's streaming quality (set on any device) wins over this device's last choice.
  const { data: prefs } = useQuery({
    queryKey: libraryKeys.preferences,
    queryFn: libraryApi.preferences,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (!prefs) return;
    usePlayerStore.getState().setQuality(prefs.streamingQuality);
    // The account's language follows the listener to every device.
    setLanguage(prefs.language);
  }, [prefs]);

  // Free accounts get a limited number of manual skips per hour (episodes don't count).
  const { user } = useSession();
  const plan = user?.plan ?? 'FREE';
  const userId = user?.id;
  // Downloads belong to one account per device.
  useEffect(() => {
    if (userId) void claimDownloads(userId);
  }, [userId]);
  useEffect(() => {
    setSkipGuard((current) => (current && isEpisodeId(current.id) ? true : takeSkip(plan)));
    return () => setSkipGuard(null);
  }, [plan]);

  // Signing out (shell unmounts) stops playback and clears the queue in this tab.
  useEffect(
    () => () => {
      resetJam();
      usePlayerStore.getState().reset();
    },
    [],
  );

  return (
    <>
      <FullScreenPlayer />
      <ShortcutsDialog />
      <JamDialog />
      <ReportDialog />
    </>
  );
}
