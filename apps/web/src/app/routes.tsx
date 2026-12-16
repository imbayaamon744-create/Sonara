import { lazy, Suspense } from 'react';
import type { RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RouteError } from '@/features/errors/RouteError';

const HomePage = lazy(() => import('@/features/home/HomePage'));
const SearchPage = lazy(() => import('@/features/search/SearchPage'));
const LibraryPage = lazy(() => import('@/features/library/LibraryPage'));
const QueuePage = lazy(() => import('@/features/queue/QueuePage'));
const AlbumPage = lazy(() => import('@/features/album/AlbumPage'));
const ArtistPage = lazy(() => import('@/features/artist/ArtistPage'));
const PlaylistPage = lazy(() => import('@/features/playlist/PlaylistPage'));
const GenrePage = lazy(() => import('@/features/genre/GenrePage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
const LikedSongsPage = lazy(() => import('@/features/collection/LikedSongsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const LyricsPage = lazy(() => import('@/features/lyrics/LyricsPage'));
const PodcastsPage = lazy(() => import('@/features/podcasts/PodcastsPage'));
const PodcastPage = lazy(() => import('@/features/podcasts/PodcastPage'));
const EpisodePage = lazy(() => import('@/features/podcasts/EpisodePage'));
const JoinJamPage = lazy(() => import('@/features/jam/JoinJamPage'));
const FriendsPage = lazy(() => import('@/features/social/FriendsPage'));
const AdminPage = lazy(() => import('@/features/admin/AdminPage'));
const WrappedPage = lazy(() => import('@/features/wrapped/WrappedPage'));
const DownloadsPage = lazy(() => import('@/features/offline/DownloadsPage'));
const NotFoundPage = lazy(() => import('@/features/errors/NotFoundPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const SignupPage = lazy(() => import('@/features/auth/SignupPage'));
const DesignSystemPage = lazy(() => import('@/features/design-system/DesignSystemPage'));

export const routes: RouteObject[] = [
  // Auth pages render outside the app shell.
  {
    path: 'login',
    element: (
      <Suspense fallback={null}>
        <LoginPage />
      </Suspense>
    ),
    errorElement: <RouteError />,
  },
  {
    path: 'signup',
    element: (
      <Suspense fallback={null}>
        <SignupPage />
      </Suspense>
    ),
    errorElement: <RouteError />,
  },
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'search', element: <SearchPage /> },
          { path: 'library', element: <LibraryPage /> },
          { path: 'queue', element: <QueuePage /> },
          { path: 'album/:id', element: <AlbumPage /> },
          { path: 'artist/:id', element: <ArtistPage /> },
          { path: 'playlist/:id', element: <PlaylistPage /> },
          { path: 'genre/:slug', element: <GenrePage /> },
          { path: 'user/:username', element: <ProfilePage /> },
          { path: 'collection/tracks', element: <LikedSongsPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'lyrics', element: <LyricsPage /> },
          { path: 'podcasts', element: <PodcastsPage /> },
          { path: 'podcast/:id', element: <PodcastPage /> },
          { path: 'episode/:id', element: <EpisodePage /> },
          { path: 'jam/:code', element: <JoinJamPage /> },
          { path: 'friends', element: <FriendsPage /> },
          { path: 'admin', element: <AdminPage /> },
          { path: 'wrapped', element: <WrappedPage /> },
        ],
      },
      // Works offline without a session check (handles sign-in itself when online).
      { path: 'downloads', element: <DownloadsPage /> },
      // Public: component documentation.
      { path: 'design-system', element: <DesignSystemPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

/** Opt into React Router v7 behaviour now so the eventual upgrade is a no-op. */
export const routerFuture = {
  v7_relativeSplatPath: true,
  v7_fetcherPersist: true,
  v7_normalizeFormMethod: true,
  v7_partialHydration: true,
  v7_skipActionErrorRevalidation: true,
} as const;
