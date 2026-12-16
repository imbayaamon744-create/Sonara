# Sonara

A music streaming web app with a refined, album-art-driven interface. Sonara streams
free and rights-cleared music (Jamendo, Audius, admin-uploaded tracks), falls back to
labelled 30-second previews (Deezer), and enriches metadata from Spotify and MusicBrainz.

> **Status:** Phase 4 — database schema, migrations and catalog seed. See [Roadmap](#roadmap).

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
5. Auth (argon2, Google OAuth, rotating refresh tokens, CSRF)
6. Catalog providers, merge/de-dupe, search
7. Player engine (crossfade, gapless, EQ, HLS, Media Session)
8. Discovery, library, playlists, pages
9. Lyrics, social, Jam sessions, podcasts
10. Wrapped, admin, PWA offline, i18n, performance & security hardening
