import { Disc3, Maximize2, PanelRight, Pause, Play, ListMusic, MicVocal } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { PreviewBadge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/icon-button';
import { JamButton } from '@/features/jam/JamButton';
import { artworkSrcSet } from '@/lib/artwork-url';
import { NowPlayingInfo } from '@/features/player/components/NowPlayingInfo';
import { PlayerOptionsMenu } from '@/features/player/components/PlayerOptionsMenu';
import { SeekBar } from '@/features/player/components/SeekBar';
import { TransportControls } from '@/features/player/components/TransportControls';
import { VolumeControl } from '@/features/player/components/VolumeControl';
import { selectCurrent, selectIsPlaying, usePlayer } from '@/features/player/player-store';
import { useUi } from '@/stores/ui';

/** Persistent bottom player: full controls on ≥ md, a compact mini player on phones. */
export function PlayerBar() {
  const panelOpen = useUi((s) => s.rightPanelOpen);
  const togglePanel = useUi((s) => s.toggleRightPanel);
  const openFull = useUi((s) => s.setFullPlayerOpen);
  const track = usePlayer(selectCurrent);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onQueue = pathname === '/queue';
  const onLyrics = pathname === '/lyrics';

  return (
    <section
      aria-label="Player"
      className="glass fixed inset-x-0 bottom-[calc(var(--mobile-tabs-height)+env(safe-area-inset-bottom))] z-20 mx-2 mb-2 rounded-xl md:static md:mx-0 md:mb-0 md:h-[var(--player-height)] md:rounded-none md:border-x-0 md:border-b-0 md:bg-background md:pb-safe-b md:backdrop-filter-none"
    >
      {/* Phones: mini player — tap opens the full-screen player. */}
      <div className="relative md:hidden">
        {track ? (
          <MiniPlayer onOpen={() => openFull(true)} />
        ) : (
          <p className="flex h-14 items-center px-4 text-sm text-muted">Nothing playing yet</p>
        )}
      </div>

      {/* Tablet / desktop */}
      <div className="hidden h-full grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-4 px-4 md:grid">
        {track ? (
          <NowPlayingInfo />
        ) : (
          <span className="text-sm text-muted">Nothing playing yet</span>
        )}
        <div className="flex flex-col items-center gap-1">
          <TransportControls />
          <SeekBar className="max-w-xl" />
        </div>
        <div className="flex items-center justify-end gap-1">
          <JamButton />
          <PlayerOptionsMenu />
          <IconButton
            label="Lyrics"
            icon={<MicVocal />}
            size="sm"
            disabled={!track}
            active={onLyrics}
            onClick={() => (onLyrics ? navigate(-1) : navigate('/lyrics'))}
          />
          <IconButton
            label="Queue"
            icon={<ListMusic />}
            size="sm"
            active={onQueue}
            onClick={() => (onQueue ? navigate(-1) : navigate('/queue'))}
          />
          <VolumeControl className="hidden lg:flex" />
          <IconButton
            label="Full-screen player"
            icon={<Maximize2 />}
            size="sm"
            disabled={!track}
            onClick={() => openFull(true)}
          />
          <IconButton
            label="Now playing view"
            icon={<PanelRight />}
            size="sm"
            active={panelOpen}
            aria-controls="now-playing-panel"
            onClick={togglePanel}
            className="hidden xl:inline-flex"
          />
        </div>
      </div>
    </section>
  );
}

function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const track = usePlayer(selectCurrent)!;
  const playing = usePlayer(selectIsPlaying);
  const toggle = usePlayer((s) => s.toggle);
  const preview = usePlayer((s) => s.stream?.kind === 'PREVIEW');
  const pct = usePlayer((s) =>
    s.durationMs ? Math.min(100, (s.positionMs / s.durationMs) * 100) : 0,
  );
  return (
    <div className="flex h-14 items-center gap-3 pl-2 pr-1">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        aria-label={`Now playing: ${track.title}. Open full-screen player`}
      >
        <Artwork
          src={track.album?.imageUrl ?? null}
          srcSet={artworkSrcSet(track.album?.imageUrl)}
          sizes="40px"
          alt=""
          fallbackIcon={Disc3}
          className="size-10 shrink-0 !rounded-md"
        />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <span className="truncate">{track.title}</span>
            {preview && <PreviewBadge />}
          </span>
          <span className="block truncate text-xs text-muted">
            {track.artists.map((a) => a.name).join(', ')}
          </span>
        </span>
      </button>
      <Link to="/queue" className="sr-only focus:not-sr-only">
        Queue
      </Link>
      <IconButton
        label={playing ? 'Pause' : 'Play'}
        icon={playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
        size="md"
        variant="ghost"
        className="text-foreground"
        onClick={toggle}
      />
      <div
        aria-hidden
        className="absolute inset-x-2 bottom-0 h-0.5 overflow-hidden rounded-full bg-foreground/15"
      >
        <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
