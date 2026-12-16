import { m } from 'framer-motion';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useSession } from '@/features/auth/hooks';
import { InstallGuide } from '@/features/install/InstallGuide';
import { OfflineBanner } from '@/features/offline/OfflineBanner';
import { PlayerRuntime } from '@/features/player/PlayerRuntime';
import { MobileTabs } from './MobileTabs';
import { PageFallback } from './PageFallback';
import { PlayerBar } from './PlayerBar';
import { RightPanel } from './RightPanel';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const { user } = useSession();

  // New page → scroll the content pane (not the window) back to the top.
  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [pathname]);

  return (
    <div className="flex h-screen h-dvh flex-col overflow-hidden pt-safe-t">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <OfflineBanner />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main
          ref={mainRef}
          id="main"
          tabIndex={-1}
          onScroll={(e) => {
            const next = e.currentTarget.scrollTop > 24;
            if (next !== scrolled) setScrolled(next);
          }}
          className="relative isolate min-w-0 flex-1 overflow-y-auto pb-[calc(var(--mobile-tabs-height)+5rem+env(safe-area-inset-bottom))] outline-none md:my-2 md:rounded-xl md:bg-surface md:pb-0 md:pr-safe-r"
        >
          <TopBar scrolled={scrolled} />
          <m.div
            key={pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="-mt-16"
          >
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </m.div>
        </main>
        <RightPanel />
      </div>
      <PlayerBar />
      <MobileTabs />
      <InstallGuide />
      {user && <PlayerRuntime key={user.id} />}
    </div>
  );
}
