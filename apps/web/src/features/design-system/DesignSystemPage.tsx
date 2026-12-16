import {
  Copy,
  Heart,
  ListPlus,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  User,
  Volume2,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDuration } from '@sonara/shared';
import { Artwork } from '@/components/ui/artwork';
import { Avatar } from '@/components/ui/avatar';
import { Badge, ExplicitBadge, PreviewBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Equalizer } from '@/components/ui/equalizer';
import { IconButton } from '@/components/ui/icon-button';
import { MediaCard } from '@/components/ui/media-card';
import { ActionMenuButton, ContextMenuArea, type MenuAction } from '@/components/ui/menu';
import {
  MediaCardSkeleton,
  Skeleton,
  SkeletonGroup,
  TrackRowSkeleton,
} from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip } from '@/components/ui/tooltip';
import { TrackRow } from '@/components/ui/track-row';
import { AccentPicker, ThemeSwitcher } from '@/features/theme/ThemeControls';
import { useResolvedTheme } from '@/features/theme/useResolvedTheme';
import { useArtColor } from '@/lib/art-color';
import { toast } from '@/lib/toast';
import { DemoRow, DemoSection } from './DemoSection';
import { demoArt, DEMO_TRACKS } from './demo-data';

const COLOR_TOKENS = [
  ['background', 'Page background'],
  ['surface', 'Panels, sidebar'],
  ['elevated', 'Menus, dialogs, hover'],
  ['foreground', 'Primary text'],
  ['muted', 'Secondary text'],
  ['accent', 'Gradient start'],
  ['accent-to', 'Gradient end'],
  ['accent-text', 'Accent as text (≥4.5:1)'],
  ['danger', 'Destructive'],
] as const;

const SECTIONS = [
  'Foundations',
  'Theme',
  'Buttons',
  'Icon buttons',
  'Badges',
  'Avatars',
  'Tabs',
  'Sliders',
  'Media cards',
  'Track rows',
  'Menus',
  'Dialog',
  'Toasts',
  'Tooltips',
  'Skeletons',
  'Album-art backdrop',
] as const;

function trackMenu(title: string): MenuAction[] {
  const say = (m: string) => () => toast(m, { description: title });
  return [
    { id: 'queue', label: 'Add to queue', icon: ListPlus, onSelect: say('Added to queue') },
    { id: 'radio', label: 'Go to song radio', icon: Radio, onSelect: say('Starting radio') },
    {
      kind: 'submenu',
      id: 'playlist',
      label: 'Add to playlist',
      icon: Plus,
      items: [
        { id: 'p1', label: 'Late Night Drive', onSelect: say('Added to Late Night Drive') },
        { id: 'p2', label: 'Focus Flow', onSelect: say('Added to Focus Flow') },
      ],
    },
    { kind: 'separator', id: 's1' },
    {
      id: 'share',
      label: 'Copy link',
      icon: Copy,
      shortcut: 'Ctrl C',
      onSelect: say('Link copied'),
    },
    {
      id: 'remove',
      label: 'Remove from playlist',
      icon: Trash2,
      destructive: true,
      onSelect: say('Removed'),
    },
  ];
}

export default function DesignSystemPage() {
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off');
  const [position, setPosition] = useState(83_000);
  const [volume, setVolume] = useState(70);
  const [playingId, setPlayingId] = useState<string | null>('t1');
  const [isPlaying, setIsPlaying] = useState(true);
  const [liked, setLiked] = useState<Set<string>>(new Set(['t2']));
  const [artSeed, setArtSeed] = useState(1);
  const mode = useResolvedTheme();
  const artColor = useArtColor(demoArt(artSeed), mode);

  const duration = 214_000;

  return (
    <div className="px-4 pb-16 pt-20 sm:px-6 lg:px-8">
      <header className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-widest text-accent-text">
          Sonara UI
        </p>
        <h1 className="mt-2 text-4xl font-extrabold sm:text-5xl">Design system</h1>
        <p className="mt-3 text-muted">
          Code-first tokens (CSS variables + Tailwind) and accessible components built on Radix
          primitives. Every component supports mouse, touch and keyboard, honours reduced motion and
          forced colours, and meets WCAG AA in both themes.
        </p>
      </header>

      <nav aria-label="Design system sections" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {SECTIONS.map((s) => (
            <li key={s}>
              <a
                href={`#${s.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                className="inline-flex min-h-9 items-center rounded-full bg-foreground/[0.07] px-3 text-xs font-semibold can-hover:hover:bg-foreground/[0.12] touch:min-h-11"
              >
                {s}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-10 flex flex-col gap-14">
        <DemoSection
          title="Foundations"
          description="Colours are RGB channel variables so any token supports alpha (e.g. bg-foreground/10). Spacing follows an 8px grid; cards use rounded-xl and soft shadows."
        >
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {COLOR_TOKENS.map(([name, use]) => (
              <li key={name} className="flex flex-col gap-2">
                <span
                  className="h-16 rounded-xl border hairline"
                  style={{ background: `rgb(var(--${name}))` }}
                />
                <code className="text-xs font-semibold">--{name}</code>
                <span className="text-xs text-muted">{use}</span>
              </li>
            ))}
            <li className="flex flex-col gap-2">
              <span className="h-16 rounded-xl bg-accent-gradient" />
              <code className="text-xs font-semibold">bg-accent-gradient</code>
              <span className="text-xs text-muted">Primary actions</span>
            </li>
          </ul>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Typography — Plus Jakarta Sans (display) · Inter (text)
              </span>
              <p className="font-display text-5xl font-extrabold tracking-tight">Display 5xl</p>
              <p className="font-display text-3xl font-bold">Heading 3xl</p>
              <p className="font-display text-xl font-bold">Heading xl</p>
              <p className="text-base">Body base — The quick brown fox jumps over the lazy dog.</p>
              <p className="text-sm text-muted">Body sm muted — secondary metadata.</p>
              <p className="text-sm tabular-nums">Tabular numbers: {formatDuration(duration)}</p>
            </div>
            <div className="flex flex-col gap-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Spacing (8px grid) · radius · elevation
              </span>
              <div className="flex items-end gap-2">
                {[1, 2, 3, 4, 6, 8].map((n) => (
                  <div key={n} className="flex flex-col items-center gap-1">
                    <span className="bg-accent-gradient" style={{ width: n * 8, height: n * 8 }} />
                    <span className="text-[0.625rem] text-muted">{n * 8}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-4">
                <div className="flex size-20 items-center justify-center rounded-lg bg-elevated text-xs">
                  lg
                </div>
                <div className="flex size-20 items-center justify-center rounded-xl bg-elevated text-xs shadow-soft">
                  xl · soft
                </div>
                <div className="flex size-20 items-center justify-center rounded-2xl bg-elevated text-xs shadow-lift">
                  2xl · lift
                </div>
                <div className="glass flex size-20 items-center justify-center rounded-xl text-xs">
                  glass
                </div>
              </div>
            </div>
          </div>
        </DemoSection>

        <DemoSection
          title="Theme"
          description="Dark-first with light mode; follows the OS by default. Accent is user-customisable — custom colours are automatically adjusted to keep WCAG AA contrast."
        >
          <DemoRow label="Mode">
            <ThemeSwitcher />
          </DemoRow>
          <DemoRow label="Accent">
            <AccentPicker />
          </DemoRow>
        </DemoSection>

        <DemoSection
          title="Buttons"
          description="Pill buttons with 44px touch targets on coarse pointers. Use asChild to render links."
        >
          <DemoRow label="Variants">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Delete</Button>
          </DemoRow>
          <DemoRow label="Sizes & states">
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <Button variant="outline">
              <Heart aria-hidden /> With icon
            </Button>
            <Button asChild variant="secondary">
              <Link to="/">As link</Link>
            </Button>
          </DemoRow>
        </DemoSection>

        <DemoSection
          title="Icon buttons"
          description="Always carry an accessible label (also used as tooltip). Toggles expose aria-pressed and an indicator dot."
        >
          <DemoRow label="Transport">
            <IconButton
              label="Shuffle"
              icon={<Shuffle />}
              active={shuffle}
              onClick={() => setShuffle((s) => !s)}
            />
            <IconButton label="Previous" icon={<SkipBack fill="currentColor" />} />
            <IconButton
              label={isPlaying ? 'Pause' : 'Play'}
              icon={
                isPlaying ? (
                  <Pause fill="currentColor" />
                ) : (
                  <Play fill="currentColor" className="ml-0.5" />
                )
              }
              variant="solid"
              onClick={() => setIsPlaying((p) => !p)}
            />
            <IconButton label="Next" icon={<SkipForward fill="currentColor" />} />
            <IconButton
              label={`Repeat: ${repeat}`}
              icon={repeat === 'one' ? <Repeat1 /> : <Repeat />}
              active={repeat !== 'off'}
              onClick={() => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))}
            />
          </DemoRow>
          <DemoRow label="Variants & sizes">
            <IconButton
              label="Play"
              icon={<Play fill="currentColor" />}
              variant="accent"
              size="xl"
            />
            <IconButton
              label="Play"
              icon={<Play fill="currentColor" />}
              variant="accent"
              size="lg"
            />
            <IconButton label="Like" icon={<Heart />} variant="subtle" />
            <IconButton label="Share" icon={<Share2 />} variant="glass" />
            <IconButton label="Volume" icon={<Volume2 />} size="sm" />
            <IconButton label="Profile" icon={<User />} size="xs" />
          </DemoRow>
        </DemoSection>

        <DemoSection title="Badges">
          <DemoRow>
            <Badge>Neutral</Badge>
            <Badge variant="accent">Premium</Badge>
            <PreviewBadge />
            <ExplicitBadge />
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <Equalizer playing={isPlaying} /> Now playing
            </span>
          </DemoRow>
        </DemoSection>

        <DemoSection title="Avatars">
          <DemoRow>
            <Avatar name="Nova Lane" size="xs" />
            <Avatar name="Nova Lane" size="sm" />
            <Avatar name="Kofi Mensah" size="md" src={demoArt(4)} />
            <Avatar name="Juno Reyes" size="lg" />
            <Avatar name="Marisol" size="lg" src="/does-not-exist.jpg" />
          </DemoRow>
        </DemoSection>

        <DemoSection
          title="Tabs"
          description="Arrow keys move between tabs; Home/End jump to the ends."
        >
          <Tabs defaultValue="all">
            <TabsList aria-label="Search filters">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="songs">Songs</TabsTrigger>
              <TabsTrigger value="artists">Artists</TabsTrigger>
              <TabsTrigger value="albums">Albums</TabsTrigger>
              <TabsTrigger value="podcasts">Podcasts</TabsTrigger>
            </TabsList>
            <TabsContent value="all" className="text-sm text-muted">
              Everything matching your search.
            </TabsContent>
            <TabsContent value="songs" className="text-sm text-muted">
              Only songs.
            </TabsContent>
            <TabsContent value="artists" className="text-sm text-muted">
              Only artists.
            </TabsContent>
            <TabsContent value="albums" className="text-sm text-muted">
              Only albums.
            </TabsContent>
            <TabsContent value="podcasts" className="text-sm text-muted">
              Only podcasts.
            </TabsContent>
          </Tabs>
          <Tabs defaultValue="overview" className="mt-8">
            <TabsList variant="underline" aria-label="Artist sections">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="about">About</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="text-sm text-muted">
              Popular tracks and releases.
            </TabsContent>
            <TabsContent value="about" className="text-sm text-muted">
              Biography and stats.
            </TabsContent>
          </Tabs>
        </DemoSection>

        <DemoSection
          title="Sliders"
          description="Thumb reveals on hover/focus with a pointer, always visible on touch. Arrow keys step; Page Up/Down jump; values are announced as text."
        >
          <div className="flex max-w-xl flex-col gap-6">
            <div className="flex items-center gap-3 text-xs tabular-nums text-muted">
              <span className="w-10 text-right">{formatDuration(position)}</span>
              <Slider
                label="Seek"
                value={position}
                max={duration}
                step={1000}
                buffered={150_000}
                getValueText={(v) => `${formatDuration(v)} of ${formatDuration(duration)}`}
                onValueChange={setPosition}
              />
              <span className="w-10">{formatDuration(duration)}</span>
            </div>
            <div className="flex w-48 items-center gap-2">
              <IconButton label="Mute" icon={<Volume2 />} size="sm" />
              <Slider
                label="Volume"
                value={volume}
                max={100}
                getValueText={(v) => `${v}%`}
                onValueChange={setVolume}
              />
            </div>
          </div>
        </DemoSection>

        <DemoSection
          title="Media cards"
          description="The whole card is a link; the play button is a separate control revealed on hover/focus (always visible on touch). Right-click or long-press for more."
        >
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-5">
            <MediaCard
              kind="album"
              title="Afterglow City"
              subtitle="2026 · Nova Lane"
              href="/album/al1"
              image={{ src: demoArt(0) }}
              onPlay={() => toast('Playing Afterglow City')}
              menuItems={trackMenu('Afterglow City')}
              isActive
              isPlaying={isPlaying}
            />
            <MediaCard
              kind="playlist"
              title="Late Night Drive"
              subtitle="Moody synths and slow-burn grooves for after dark."
              href="/playlist/p1"
              image={{ src: demoArt(2) }}
              onPlay={() => toast('Playing Late Night Drive')}
            />
            <MediaCard
              kind="artist"
              title="Kofi Mensah"
              subtitle="Artist"
              href="/artist/a5"
              image={{ src: demoArt(5) }}
              onPlay={() => toast('Playing Kofi Mensah')}
            />
            <MediaCard
              kind="podcast"
              title="The Mix Down"
              subtitle="Weekly · Studio stories"
              href="/podcast/pd1"
              image={{ src: demoArt(3) }}
            />
            <MediaCard
              kind="mix"
              title="Daily Mix 1"
              subtitle="Missing artwork falls back to an icon"
              href="/playlist/mix1"
              onPlay={() => toast('Playing Daily Mix 1')}
            />
          </div>
          <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-4">
            {['Liked Songs', 'Discover Weekly', 'Focus Flow', 'Release Radar'].map((t, i) => (
              <MediaCard
                key={t}
                layout="compact"
                kind="playlist"
                title={t}
                href={`/playlist/c${i}`}
                image={{ src: demoArt(i + 3) }}
                onPlay={() => toast(`Playing ${t}`)}
              />
            ))}
          </div>
        </DemoSection>

        <DemoSection
          title="Track rows"
          description="Double-click (mouse) or tap (touch) to play. The play button, like and More menu are all keyboard reachable; the same actions are on right-click / long-press."
          className="px-0 sm:px-2"
        >
          <div role="list" aria-label="Demo tracks">
            {DEMO_TRACKS.map((t, i) => (
              <div role="listitem" key={t.id}>
                <TrackRow
                  track={t}
                  index={i + 1}
                  isActive={playingId === t.id}
                  isPlaying={playingId === t.id && isPlaying}
                  isLiked={liked.has(t.id)}
                  onPlay={(tr) => {
                    setPlayingId(tr.id);
                    setIsPlaying(true);
                  }}
                  onPause={() => setIsPlaying(false)}
                  onToggleLike={(tr) =>
                    setLiked((prev) => {
                      const next = new Set(prev);
                      if (next.has(tr.id)) next.delete(tr.id);
                      else next.add(tr.id);
                      return next;
                    })
                  }
                  menuItems={trackMenu(t.title)}
                />
              </div>
            ))}
          </div>
        </DemoSection>

        <DemoSection
          title="Menus"
          description="Context menus open on right-click or long-press; every context menu has an equivalent More button for keyboard and touch users."
        >
          <div className="flex flex-wrap items-center gap-4">
            <ContextMenuArea items={trackMenu('Context area')}>
              <div className="flex h-28 w-64 items-center justify-center rounded-xl border border-dashed border-foreground/30 text-sm text-muted">
                Right-click or long-press here
              </div>
            </ContextMenuArea>
            <ActionMenuButton
              label="More options"
              items={trackMenu('Menu button')}
              variant="subtle"
              size="md"
            />
          </div>
        </DemoSection>

        <DemoSection
          title="Dialog"
          description="Centred on larger screens, a bottom sheet on phones. Focus is trapped and restored; Escape closes."
        >
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Create playlist</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create playlist</DialogTitle>
                <DialogDescription>
                  Give your playlist a name. You can change it later.
                </DialogDescription>
              </DialogHeader>
              <label className="flex flex-col gap-2 text-sm font-semibold">
                Name
                <input
                  className="h-11 rounded-lg bg-foreground/[0.07] px-3 font-normal outline-none ring-ring focus-visible:ring-2"
                  defaultValue="My Playlist #1"
                />
              </label>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="ghost">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button onClick={() => toast.success('Playlist created')}>Create</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </DemoSection>

        <DemoSection
          title="Toasts"
          description="Announced politely to screen readers; positioned above the player."
        >
          <DemoRow>
            <Button variant="outline" onClick={() => toast('Added to queue')}>
              Info
            </Button>
            <Button variant="outline" onClick={() => toast.success('Saved to Liked Songs')}>
              Success
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast.error('Playback failed', { description: 'Check your connection.' })
              }
            >
              Error
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast('Removed from playlist', {
                  action: { label: 'Undo', onClick: () => toast('Restored') },
                })
              }
            >
              With action
            </Button>
          </DemoRow>
        </DemoSection>

        <DemoSection
          title="Tooltips"
          description="Supplementary only — never the sole source of information."
        >
          <DemoRow>
            <Tooltip content="Opens in a new view" side="right">
              <Button variant="outline">Hover or focus me</Button>
            </Tooltip>
          </DemoRow>
        </DemoSection>

        <DemoSection
          title="Skeletons"
          description="Shape-matched placeholders; grouped with one polite status announcement."
        >
          <SkeletonGroup label="Loading demo content" className="grid gap-6 lg:grid-cols-2">
            <div className="grid grid-cols-3 gap-1">
              <MediaCardSkeleton />
              <MediaCardSkeleton />
              <MediaCardSkeleton round />
            </div>
            <div>
              <TrackRowSkeleton />
              <TrackRowSkeleton />
              <TrackRowSkeleton />
              <Skeleton className="mx-4 mt-2 h-10 w-32 rounded-full" />
            </div>
          </SkeletonGroup>
        </DemoSection>

        <DemoSection
          title="Album-art backdrop"
          description="The dominant colour of the current artwork is extracted client-side and toned for legibility, then used as the page gradient."
        >
          <div
            className="overflow-hidden rounded-xl bg-gradient-to-b from-[rgb(var(--art-color))] to-surface p-6 transition-[background] duration-700"
            style={artColor ? ({ '--art-color': artColor } as React.CSSProperties) : undefined}
          >
            <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
              <Artwork
                src={demoArt(artSeed)}
                alt="Demo album cover"
                className="w-40 shadow-lift sm:w-48"
              />
              <div>
                <p className="text-sm font-semibold">Album</p>
                <p className="font-display text-4xl font-extrabold">Weightless Hours</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {[0, 1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-label={`Use cover ${s + 1}`}
                      aria-pressed={artSeed === s}
                      onClick={() => setArtSeed(s)}
                      className="size-11 overflow-hidden rounded-lg ring-foreground ring-offset-2 ring-offset-background aria-pressed:ring-2"
                    >
                      <img src={demoArt(s)} alt="" className="size-full" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </DemoSection>
      </div>
    </div>
  );
}
