# Sonara

A music streaming web app with a refined, album-art-driven interface. Sonara streams
free and rights-cleared music (Jamendo, Audius, admin-uploaded tracks), falls back to
labelled 30-second previews (Deezer), and enriches metadata from Spotify and MusicBrainz.

> **Status:** all 10 build phases complete; next up is choosing an API host and deploying. See [Roadmap](#roadmap).

## Quick start

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm dev        # web → http://localhost:5173 · API → http://localhost:4000/health
```

Full account / key setup is in **[SETUP.md](SETUP.md)**.

## Repository layout

```
apps/
  web/            React 18 · Vite · React Router 6 · Tailwind · TanStack Query · Zustand
  api/            NestJS 12 (Fastify adapter, ESM) · Prisma · Redis · Socket.IO
packages/
  shared/         zod schemas, DTO types, constants, utils shared by web + api
platform/         Feature-detected browser adapters (audio unlock, HLS, Media Session,
                  Wake Lock, PWA install) — every API degrades gracefully
.github/workflows CI: format · lint · typecheck · unit · build · Playwright ×5
```

The frontend is organised by feature (`apps/web/src/features/<feature>`), the API by Nest
module (`apps/api/src/modules/<module>`).

## Scripts

| Command          | Description                                       |
| ---------------- | ------------------------------------------------- |
| `pnpm dev`       | Run web + API in watch mode                       |
| `pnpm build`     | Build every workspace                             |
| `pnpm lint`      | Type-aware ESLint, `--max-warnings=0`             |
| `pnpm format`    | Prettier write (`format:check` in CI)             |
| `pnpm typecheck` | TypeScript across all workspaces                  |
| `pnpm test`      | Vitest (+ React Testing Library) unit/integration |
| `pnpm test:e2e`  | Playwright across 5 browser/device projects       |

Pre-commit hooks (Husky + lint-staged) lint and format staged files.

## Browser support

Sonara targets the **latest two versions** of each browser below. Every modern API is
feature-detected; unsupported features are hidden or degrade rather than crash.

| Browser          | Platforms                      | Playback | Media Session / lock screen    | PWA install          | Wake Lock (lyrics) | Notes                                                      |
| ---------------- | ------------------------------ | -------- | ------------------------------ | -------------------- | ------------------ | ---------------------------------------------------------- |
| Chrome           | Windows, macOS, Linux, Android | ✅       | ✅                             | ✅                   | ✅                 | hls.js via MSE                                             |
| Edge             | Windows, macOS, Linux          | ✅       | ✅                             | ✅                   | ✅                 | hls.js via MSE                                             |
| Firefox          | Windows, macOS, Linux, Android | ✅       | ✅                             | ⚠️ Android only      | ✅                 | Desktop Firefox has no install prompt                      |
| Safari           | macOS                          | ✅       | ✅                             | ✅ (Add to Dock)     | ✅                 | Native HLS                                                 |
| Safari           | iOS / iPadOS                   | ✅       | ✅ (limited seek on older iOS) | 📖 in-app A2HS guide | ✅                 | Native HLS; audio unlocked on first tap; background limits |
| Samsung Internet | Android                        | ✅       | ✅                             | ✅                   | ✅                 | hls.js via MSE                                             |

Accessibility & preferences: `prefers-color-scheme`, `prefers-reduced-motion` and
`forced-colors` are honoured; layouts use `100dvh` and `env(safe-area-inset-*)`.

Automated coverage: Playwright runs **Chromium, Firefox, WebKit, Pixel 7 (Chrome)** and
**iPhone 15 (Safari)** projects on every push.

## Design system

Tokens live in [`apps/web/src/styles/tokens.css`](apps/web/src/styles/tokens.css) (CSS variables)
and [`tailwind.config.ts`](apps/web/tailwind.config.ts). Components are in
[`apps/web/src/components/ui`](apps/web/src/components/ui) and documented live at **`/design-system`**.

- **Theme:** dark-first, light mode, follows the OS by default; applied before first paint.
- **Accent:** six presets or any custom colour. The theme engine adjusts lightness so accent
  text is ≥4.5:1 and accent surfaces ≥3:1 on every surface, and button labels ≥4.5:1 —
  verified by unit tests for every preset in both themes.
- **Interaction parity:** hover-reveal controls are always visible on touch (`touch:` variant);
  every right-click/long-press menu has an equivalent "More" button.
- **Accessibility:** axe-core WCAG 2.1 AA scans run in Playwright on 5 browser/device projects
  in both themes.

## Database

PostgreSQL (Supabase in hosted environments) via **Prisma 7** with the `pg` driver adapter.
Schema: [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma).

- **Search:** `pg_trgm` GIN indexes on track/album/artist/playlist/podcast titles and profile names.
- **Catalog identity:** tracks are de-duplicated across providers by **ISRC** (fallback: normalised
  title + primary artist); provider ids are stored per entity.
- **Streams:** only a provider reference is stored (`audioSource` + `audioRef`) — Deezer and
  Audius URLs are signed and short-lived, so fresh URLs are resolved at play time.
- **Supabase hardening:** RLS is enabled (no policies) on every table so the Data API exposes nothing.
- **Seed:** `pnpm db:seed` is idempotent — re-running updates rows in place.

## Authentication

- **Passwords:** argon2id (OWASP parameters), generic errors for unknown emails with equalised
  timing, and a per-email lockout after 10 failures in 15 minutes (Redis).
- **Sessions:** 15-minute JWT access cookie + opaque 30-day refresh cookie, both httpOnly.
  Refresh tokens rotate on every use and are stored only as keyed hashes; replaying a rotated
  token revokes the whole session family. Concurrent refreshes from two tabs are tolerated.
- **CSRF:** signed double-submit token (`X-CSRF-Token`) plus an Origin allowlist on every
  state-changing request.
- **Google:** OAuth 2.0 authorisation-code flow with PKCE, state and nonce; ID token verified
  against Google's JWKS. A verified Google email links to an existing account.
- **Rate limits:** Redis-backed, 300/min per IP by default; sign-up 5/min, login 10/min.
- **Web:** `useSession()`; a single shared refresh retries requests after the access token
  expires; protected routes redirect to `/login?next=…`.

## Catalog & search

- **Providers** (`apps/api/src/modules/catalog/providers/`) implement one `MusicProvider` interface:
  Deezer (charts, related artists, 30 s previews), Audius and Jamendo (full-length free streams),
  Spotify (metadata only), MusicBrainz + Cover Art Archive (fallback metadata) and a local library
  served through short-lived signed URLs from S3-compatible storage. An adapter whose keys are
  missing is disabled automatically.
- **Merging:** imported tracks are de-duplicated by ISRC (fallback: normalised title + artist) and
  persisted; provider responses are cached in Redis.
- **Streams:** `GET /api/tracks/:id/stream` resolves a fresh URL at play time — local file, then the
  full-length provider stream, then a Deezer preview (`kind: "PREVIEW"` → Preview badge). The
  plan caps quality (Free → normal, Premium → very high).
- **Radio & recommendations** are computed in-house from co-listening history, related artists,
  same-artist tracks and genre neighbours, with a daily rotation and per-artist diversity.
- **Search:** a `SearchService` interface backed by `pg_trgm` (swappable to Meilisearch). A fast
  index-backed pass runs first; a looser typo-tolerant pass runs only when it finds fewer than three
  rows. Thin local results trigger a one-off live import from the free providers.
- **Health:** `/health` pings the database, Redis and each enabled provider (cached 60 s). It
  reports `degraded` only when the database or Redis is down.

## Player

- **Engine** (`apps/web/src/features/player/audio-engine.ts`): two persistent HTML5 `<audio>`
  decks. The next track is preloaded on the idle deck for a near-gapless hand-off, or a 1–12 s
  crossfade. HLS plays natively on Safari/iOS and through hls.js (light build, loaded on demand)
  elsewhere. Playback only ever starts from a user action; both decks are unlocked in that first
  gesture so iOS allows automatic track changes later.
- **Equaliser:** Web Audio presets. The audio graph is only built while the EQ is on, because it
  needs CORS on every audio host and pauses in the background on iOS. If a host refuses CORS, that
  track plays without the EQ and the menu says so.
- **State:** a Zustand store (`usePlayer`) holds the queue (drag-and-drop with Move up / Move down
  fallbacks, play next, add to queue, remove, shuffle that restores the original order, repeat
  off/all/one), volume, speed, crossfade, EQ and sleep timer. Signed, short-lived stream URLs are
  fetched at play time and re-fetched automatically if one expires mid-track.
- **Persistence:** the queue and position are saved to the API (`/api/me/player/queue`) soon after
  changes, every 15 s while playing and when the page is hidden; they're restored paused on the
  next visit. Listens over 5 s are recorded in `listening_history` (feeds recommendations).
- **Controls everywhere:** Media Session (lock screen, notifications, hardware keys), keyboard
  shortcuts (press `?`), full-screen player with an album-art backdrop, phone mini player.

## Library & discovery

- **Home** (`/api/me/home`): quick picks, Made for You (Daily Mixes built from your listening
  clusters + Discover Weekly of unheard tracks, refreshed daily in the background), Recently
  Played, Top Charts, New Releases, popular artists/playlists and Genres & Moods.
- **Library:** Liked Songs, saved albums and playlists, followed artists, folders (nestable),
  filter chips, sort, text filter, list/grid. One uniform API: `PUT/DELETE
/api/me/library/:type/:id` and `GET /api/me/library/contains`.
- **Playlists:** create/edit/delete, public/private/collaborative, cover taken from the first
  track, add from any track menu or by dragging rows onto a playlist in the sidebar (mouse), and
  reorder by drag handle (mouse + touch) with Move up / Move down for keyboard and screen readers.
  Positions are fractional, so a reorder updates one row. Lists over 100 tracks are virtualised;
  there, reordering uses Move up / Move down only.
- **Pages:** Album, Artist, Playlist, Genre, Liked Songs, Profile (public/private), Queue,
  Settings (theme, accent, language, streaming quality, explicit filter, privacy, connected
  accounts).

## Lyrics, social, Jam & podcasts

- **Lyrics** (`/lyrics`): synced LRC lyrics from [LRCLIB](https://lrclib.net) (free, no key),
  cached in Redis for a week (misses for a day). The current line is highlighted and followed;
  tap a line to jump there. Full-screen mode uses the Fullscreen API where available and keeps
  the screen on with the Screen Wake Lock API (feature-detected, silently skipped elsewhere).
- **Social:** follow people from their profile; the **Friends** tab in the side panel (or
  `/friends` on phones) shows what they're playing — live over Socket.IO — or played in the
  last week. Listeners can turn this off in Settings → Privacy. Share links everywhere.
- **Jam** (real-time group listening): start one from the account menu or the player bar and
  share the 6-character code or `/jam/CODE` link. Everyone hears the same thing and can play,
  pause, skip, seek and add songs. State lives in Redis and broadcasts go through the
  Socket.IO Redis adapter, so it works across multiple API instances. Sockets authenticate with
  the same cookies as the API and only accept allowed origins.
- **Podcasts** (`/podcasts`): shows come from Apple's public directory (no key) and their RSS
  feeds; `pnpm --filter @sonara/api db:seed:podcasts` imports the current top shows. Follow
  shows, read sanitised episode notes, and resume episodes where you left off on any device.
  Feed fetching is SSRF-guarded (public addresses only, size and redirect limits).

## Wrapped, plans, admin & offline

- **Wrapped** (`/wrapped`, account menu → Your Wrapped): a yearly review in the listener's own
  time zone — minutes, top songs/artists/genres, peak hour, biggest day and a monthly chart —
  told as a few slides (buttons, dots or ←/→; no auto-advance; reduced motion respected).
- **Free / Premium:** Free streams up to normal quality with 6 manual skips per rolling hour
  (per device; episodes don't count). Premium unlocks very-high quality, unlimited skips and
  offline downloads. Admins change plans from the dashboard.
- **Offline downloads (Premium):** "Download" in a song's menu saves full-length progressive
  tracks to Cache Storage; they play from a `blob:` URL (seekable everywhere), offline too.
  Sources must allow cross-origin reads (CORS) — those that don't are reported clearly.
  `/downloads` lists them and works without a connection; signing in as another account on the
  device clears them.
- **PWA:** installable (manifest, maskable icons, shortcuts); the service worker precaches the
  app shell and caches artwork, never API responses or audio. Updates wait for the listener to
  tap **Reload**. Chromium shows an **Install app** entry; iOS gets an Add to Home Screen guide.
- **Admin dashboard** (`/admin`, admins only): overview stats, user search with plan/role
  changes and disabling (ends that user's sessions), track takedowns (unplayable everywhere,
  stream caches cleared), and the queue of content reports filed from track, playlist and
  profile menus. Grant the first admin with
  `pnpm --filter @sonara/api admin:grant you@example.com` (add `--revoke` to undo); role and
  plan changes reach an open session within 15 minutes (next token refresh).
- **Languages:** the app chrome (navigation, menus, settings, offline messages) is translated
  into English, Spanish, French, German, Portuguese and Swahili; it follows the account's
  language setting and sets `<html lang>`. Catalog content keeps its original language.
- **Performance & hardening:** BlurHash placeholders for artwork
  (`pnpm --filter @sonara/api db:blurhash` backfills them), immutable caching for hashed assets
  and a strict CSP via [`apps/web/public/_headers`](apps/web/public/_headers), per-connection
  rate limits and a 64 KB frame cap on Jam sockets, and control-character-safe redirects.

### Known dependency advisories

`pnpm audit` reports React Router 6.x advisories fixed only in v7 (the spec pins v6). They
concern SSR hydration and loader `redirect()` (not used here), a self-inflicted slow route match,
and an open redirect through crafted `<Link>` targets — Sonara only navigates to fixed routes and
to post-login paths that are checked for `//`, backslashes and control characters. The rest are
in build-time tooling (workbox-build, Nest CLI, Prisma's config loader), not the running app.

## Tech decisions

- **NestJS on Fastify** — Nest's module/guard/gateway structure with Fastify's throughput.
- **TypeScript 6.0** — pinned below 7.x until `typescript-eslint` supports the native compiler.
- **Workspace source resolution** — web and tests resolve `@sonara/*` from source via the
  `@sonara/source` export condition; the API consumes the built `dist`.
- **Spotify scope** — metadata only. Charts come from Deezer; recommendations are
  computed in-house (Spotify closed those endpoints to new apps in Nov 2024).

## Roadmap

1. ✅ Plan, folder structure, accounts/keys
2. ✅ Monorepo, tooling, CI, app skeletons
3. ✅ Design system & component library (`/design-system`)
4. ✅ Database schema, Prisma, seed (500+ tracks / 20+ genres)
5. ✅ Auth (argon2, Google OAuth, rotating refresh tokens, CSRF)
6. ✅ Catalog providers, merge/de-dupe, search
7. ✅ Player engine (crossfade, gapless, EQ, HLS, Media Session)
8. ✅ Discovery, library, playlists, pages
9. ✅ Lyrics, social, Jam sessions, podcasts
10. ✅ Wrapped, admin, PWA offline, i18n, performance & security hardening
