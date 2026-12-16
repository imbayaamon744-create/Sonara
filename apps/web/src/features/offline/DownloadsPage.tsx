import { ArrowDownCircle, Play, Trash2, WifiOff } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/hooks';
import { TrackList } from '@/features/catalog/TrackList';
import { usePlayActions } from '@/features/player/use-play-actions';
import { useOnline } from './use-online';
import { offlineSupported, removeDownload, useDownloads } from './offline-store';

const formatBytes = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`;

/** Songs saved on this device. Works offline, even when the session can't be checked. */
export default function DownloadsPage() {
  const { user, status } = useSession();
  const online = useOnline();
  const items = useDownloads((s) => s.items);
  const ownerId = useDownloads((s) => s.ownerId);
  const { playList } = usePlayActions();

  // Online and signed out: this page is personal, so sign in first.
  if (online && status === 'anonymous') return <Navigate to="/login?next=%2Fdownloads" replace />;
  const visible = user ? (ownerId === user.id ? items : []) : online ? [] : items;
  const tracks = visible.map((i) => i.track);
  const bytes = visible.reduce((n, i) => n + i.bytes, 0);

  return (
    <div className="pb-10">
      <PageHero
        eyebrow="On this device"
        title="Downloads"
        imageUrl={null}
        fallbackIcon={ArrowDownCircle}
        color="#0f766e"
        art={
          <div
            aria-hidden
            className="flex size-48 shrink-0 items-center justify-center rounded-xl bg-accent-gradient text-accent-foreground shadow-lift md:size-56"
          >
            <ArrowDownCircle className="size-20" />
          </div>
        }
        meta={
          <span className="text-muted">
            {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
            {bytes > 0 && ` • ${formatBytes(bytes)}`}
          </span>
        }
      />
      <ActionBar>
        <Button disabled={!tracks.length} onClick={() => playList(tracks, 0, null)}>
          <Play aria-hidden /> Play
        </Button>
      </ActionBar>
      <div className="px-2 sm:px-4">
        {!online && (
          <p className="mx-2 mb-4 flex items-center gap-2 rounded-lg bg-elevated p-3 text-sm">
            <WifiOff aria-hidden className="size-4 shrink-0" /> You’re offline. Your downloads still
            play.
          </p>
        )}
        {!offlineSupported() ? (
          <p className="px-2 py-12 text-center text-muted">
            This browser can’t save music for offline listening.
          </p>
        ) : tracks.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <ArrowDownCircle aria-hidden className="size-12 text-muted" />
            <h2 className="font-display text-2xl font-bold">Listen without a connection</h2>
            <p className="max-w-md text-muted">
              {user?.plan === 'PREMIUM'
                ? 'Choose “Download” from a song’s menu. Full-length songs from supported sources can be saved.'
                : 'Downloads are part of Premium.'}
            </p>
            {online && (
              <Link to="/library" className="font-semibold underline">
                Go to Your Library
              </Link>
            )}
          </div>
        ) : (
          <TrackList
            tracks={tracks}
            label="Downloaded songs"
            showLikes={false}
            onPlay={(i) => playList(tracks, i, null)}
            extraMenu={(t) => [
              {
                id: 'remove-download',
                label: 'Remove download',
                icon: Trash2,
                onSelect: () => void removeDownload(t.id),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
