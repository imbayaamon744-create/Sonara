import { ChevronDown, Disc3, ListMusic, MicVocal } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { ExplicitBadge, PreviewBadge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/icon-button';
import { ActionMenuButton } from '@/components/ui/menu';
import { useResolvedTheme } from '@/features/theme/useResolvedTheme';
import { useArtColor } from '@/lib/art-color';
import { artworkSrcSet } from '@/lib/artwork-url';
import { useUi } from '@/stores/ui';
import { selectCurrent, usePlayer } from '../player-store';
import { useTrackMenu } from '../use-track-menu';
import { PlayerOptionsMenu } from './PlayerOptionsMenu';
import { SeekBar } from './SeekBar';
import { TransportControls } from './TransportControls';
import { VolumeControl } from './VolumeControl';
import { artistHref } from '@/lib/episode-track';

/** Full-screen "now playing" view with an album-art-derived backdrop. */
export function FullScreenPlayer() {
  const open = useUi((s) => s.fullPlayerOpen);
  const setOpen = useUi((s) => s.setFullPlayerOpen);
  const track = usePlayer(selectCurrent);
  const preview = usePlayer((s) => s.stream?.kind === 'PREVIEW');
  const mode = useResolvedTheme();
  const art = track?.album?.imageUrl ?? null;
  const color = useArtColor(art, mode);
  const menuFor = useTrackMenu();
  const navigate = useNavigate();

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <DialogPrimitive.Root open={open && !!track} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-gradient-to-b from-[rgb(var(--art-color))] to-background px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-foreground outline-none transition-[background] duration-700 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom motion-reduce:animate-none"
          style={color ? ({ '--art-color': color } as CSSProperties) : undefined}
        >
          {track && (
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 landscape:max-md:max-w-3xl landscape:max-md:flex-row landscape:max-md:items-center">
              <header className="flex items-center justify-between landscape:max-md:hidden">
                <DialogPrimitive.Close asChild>
                  <IconButton label="Close full-screen player" icon={<ChevronDown />} size="md" />
                </DialogPrimitive.Close>
                <DialogPrimitive.Title className="text-center text-xs font-semibold uppercase tracking-wider text-muted">
                  Now playing
                </DialogPrimitive.Title>
                <ActionMenuButton
                  label={`More options for ${track.title}`}
                  items={menuFor(track)}
                  size="md"
                />
              </header>
              <Artwork
                src={art}
                srcSet={artworkSrcSet(art)}
                sizes="(min-width: 640px) 28rem, 90vw"
                alt={track.album ? `Cover of ${track.album.title}` : ''}
                fallbackIcon={Disc3}
                priority
                className="aspect-square w-full shadow-lift landscape:max-md:w-48 landscape:max-md:shrink-0"
              />
              <div className="flex flex-col gap-5 landscape:max-md:flex-1">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-display text-2xl font-bold">
                    <span className="truncate">{track.title}</span>
                    {track.explicit && <ExplicitBadge />}
                    {preview && <PreviewBadge />}
                  </p>
                  <p className="truncate text-muted">
                    {track.artists.map((a, i) => (
                      <span key={a.id}>
                        {i > 0 && ', '}
                        <Link
                          to={artistHref(track, a.id)}
                          onClick={() => setOpen(false)}
                          className="hover:text-foreground hover:underline"
                        >
                          {a.name}
                        </Link>
                      </span>
                    ))}
                  </p>
                </div>
                <SeekBar />
                <TransportControls size="lg" />
                <div className="flex items-center justify-between">
                  <PlayerOptionsMenu side="top" />
                  <VolumeControl className="hidden sm:flex" />
                  <div className="flex items-center gap-1">
                    <IconButton
                      label="Lyrics"
                      icon={<MicVocal />}
                      size="md"
                      onClick={() => go('/lyrics')}
                    />
                    <IconButton
                      label="Queue"
                      icon={<ListMusic />}
                      size="md"
                      onClick={() => go('/queue')}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
