import { Disc3, X } from 'lucide-react';
import { AnimatePresence, m } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Artwork } from '@/components/ui/artwork';
import { IconButton } from '@/components/ui/icon-button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TrackRow } from '@/components/ui/track-row';
import { toRow } from '@/features/catalog/to-ui';
import { selectCurrent, usePlayer } from '@/features/player/player-store';
import { FriendActivityList } from '@/features/social/FriendActivityList';
import { artworkSrcSet } from '@/lib/artwork-url';
import { useUi } from '@/stores/ui';

/** Collapsible side panel (≥ xl): now playing (artwork, credits, what's next) and friends. */
export function RightPanel() {
  const open = useUi((s) => s.rightPanelOpen);
  const setOpen = useUi((s) => s.setRightPanelOpen);
  const [tab, setTab] = useState<'now' | 'friends'>('now');
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.aside
          key="right-panel"
          id="now-playing-panel"
          aria-label="Now playing and friends"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: '20rem', opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="hidden shrink-0 overflow-hidden py-2 pr-[max(0.5rem,env(safe-area-inset-right))] xl:block"
        >
          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as 'now' | 'friends')}
            className="flex h-full w-[19.5rem] flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <TabsList aria-label="Side panel">
                <TabsTrigger value="now">Now playing</TabsTrigger>
                <TabsTrigger value="friends">Friends</TabsTrigger>
              </TabsList>
              <IconButton
                label="Close side panel"
                icon={<X />}
                size="sm"
                onClick={() => setOpen(false)}
              />
            </div>
            <TabsContent value="now" className="mt-0 flex flex-col gap-4">
              <PanelBody />
            </TabsContent>
            <TabsContent value="friends" className="mt-0">
              <FriendActivityList compact />
            </TabsContent>
          </Tabs>
        </m.aside>
      )}
    </AnimatePresence>
  );
}

function PanelBody() {
  const track = usePlayer(selectCurrent);
  const upNext = usePlayer(useShallow((s) => s.items.slice(s.index + 1, s.index + 4)));
  const index = usePlayer((s) => s.index);
  const jumpTo = usePlayer((s) => s.jumpTo);
  if (!track) {
    return (
      <>
        <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-elevated">
          <Disc3 aria-hidden className="size-16 text-muted" />
        </div>
        <p className="text-sm text-muted">Start playing something to see details here.</p>
      </>
    );
  }
  return (
    <>
      <Artwork
        src={track.album?.imageUrl ?? null}
        srcSet={artworkSrcSet(track.album?.imageUrl)}
        sizes="288px"
        alt=""
        fallbackIcon={Disc3}
        className="aspect-square w-full"
      />
      <div className="min-w-0">
        <p className="truncate font-display text-xl font-bold">{track.title}</p>
        <p className="truncate text-sm text-muted">{track.artists.map((a) => a.name).join(', ')}</p>
      </div>
      {upNext.length > 0 && (
        <section aria-labelledby="panel-next" className="rounded-xl bg-elevated p-3">
          <div className="mb-1 flex items-center justify-between">
            <h3 id="panel-next" className="text-sm font-bold">
              Next in queue
            </h3>
            <Link
              to="/queue"
              className="text-xs font-semibold text-muted hover:text-foreground hover:underline"
            >
              Open queue
            </Link>
          </div>
          <ol>
            {upNext.map((item, i) => (
              <li key={item.uid}>
                <TrackRow
                  track={toRow(item.track)}
                  showAlbum={false}
                  onPlay={() => jumpTo(index + 1 + i)}
                />
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
