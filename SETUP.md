# Sonara — Setup Guide

This guide takes you from a fresh machine to a running local stack, then to hosted services.
**No Docker is used anywhere.** Every key below says which `.env` file and variable it goes into.

- `apps/api/.env` ← copy of `apps/api/.env.example` (all server secrets)
- `apps/web/.env` ← copy of `apps/web/.env.example` (public `VITE_*` values only)

---

## 1. Toolchain

| Tool    | Version     | Install                                                                                |
| ------- | ----------- | -------------------------------------------------------------------------------------- |
| Node.js | 24 LTS      | [nodejs.org](https://nodejs.org) or `nvm use` / `fnm use` (reads `.nvmrc`)             |
| pnpm    | 12.x        | `corepack enable` (needs admin on Windows) **or** `npm i -g pnpm --allow-scripts=pnpm` |
| Git     | any current | [git-scm.com](https://git-scm.com)                                                     |

```bash
pnpm install
pnpm --filter @sonara/web exec playwright install   # browsers for E2E tests (one-off)
```

## 2. Database — Supabase (recommended)

Sonara uses Supabase purely as hosted PostgreSQL through Prisma (no Supabase client SDK).

1. <https://supabase.com/dashboard> → **New project**. Choose the region closest to where the
   API will run, and save the **database password** somewhere safe.
2. Open the project → click **Connect** (top bar) → **Connection string** tab.
3. Copy two strings and replace `[YOUR-PASSWORD]` (URL-encode special characters, e.g. `@` → `%40`):

   | Supabase string        | Port | → `apps/api/.env` | Used for                                 |
   | ---------------------- | ---- | ----------------- | ---------------------------------------- |
   | **Transaction pooler** | 6543 | `DATABASE_URL`    | The running API (many short connections) |
   | **Session pooler**     | 5432 | `DIRECT_URL`      | Migrations and the seed script           |

   > Use the **session pooler** rather than the "Direct connection" for `DIRECT_URL`: direct
   > connections (`db.<ref>.supabase.co`) are IPv6-only on the free tier and fail on most
   > IPv4-only home networks and CI runners.

4. Apply the schema and seed the catalog (≈3 minutes, safe to re-run):

   ```bash
   pnpm db:migrate      # prisma migrate deploy — also enables the pg_trgm extension
   pnpm db:seed         # ≥500 tracks across 24 genres + editorial playlists
   ```

5. _(Optional, stricter TLS)_ Project **Settings → Database → SSL Configuration → Download
   certificate**, save it (e.g. `apps/api/certs/supabase-ca.crt`, git-ignored) and set
   `DATABASE_SSL_CA=certs/supabase-ca.crt` to fully verify the server certificate. Without it the
   connection is still encrypted.

**Security:** every table has Row Level Security enabled with no policies, so Supabase's
auto-generated Data API (anon/authenticated keys) cannot read or write anything. The API
connects as the database owner and is unaffected. You can additionally turn off the Data API
under **Settings → Data API**.

**Free-tier note:** inactive free projects are paused after a week; resume from the dashboard.

### Alternative: local PostgreSQL (16+)

| OS      | Install                                                                                   |
| ------- | ----------------------------------------------------------------------------------------- |
| Windows | [EDB installer](https://www.postgresql.org/download/windows/) — tick "Command Line Tools" |
| macOS   | `brew install postgresql@17 && brew services start postgresql@17`                         |
| Linux   | `sudo apt install postgresql` (or your distro's package)                                  |

```sql
CREATE ROLE sonara WITH LOGIN PASSWORD 'sonara' CREATEDB;
CREATE DATABASE sonara OWNER sonara;
```

→ `apps/api/.env`: `DATABASE_URL` and `DIRECT_URL` =
`postgresql://sonara:sonara@localhost:5432/sonara`, then run the same `pnpm db:migrate` /
`pnpm db:seed` commands.

### Checking the seed without a database

`pnpm db:seed:dry` fetches and de-duplicates the catalog from the providers and prints a report
without writing anything — handy for verifying provider access.

## 3. Local Redis

| OS      | Install                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows | [Memurai Developer](https://www.memurai.com/get-memurai) (Redis-compatible, runs as a service) **or** Redis inside WSL2: `sudo apt install redis-server && sudo service redis-server start` |
| macOS   | `brew install redis && brew services start redis`                                                                                                                                           |
| Linux   | `sudo apt install redis-server`                                                                                                                                                             |

→ `apps/api/.env`: `REDIS_URL=redis://localhost:6379`

## 4. Auth secrets (required)

Generate four independent secrets:

```bash
node -e "for (const k of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','COOKIE_SECRET','CSRF_SECRET']) console.log(k + '=' + require('crypto').randomBytes(48).toString('base64url'))"
```

→ paste the output into `apps/api/.env`.

## 5. Music provider keys

Adapters whose keys are missing are **disabled automatically** — the app still runs.
`GET http://localhost:4000/health` shows which adapters are enabled.

### Jamendo — recommended (full-length CC tracks, used by the seed script)

1. Sign in at <https://devportal.jamendo.com> → **My Applications** → **Create application**.
2. Copy the **Client ID** (the secret is not needed for read-only API use).

→ `apps/api/.env`: `JAMENDO_CLIENT_ID`

### Spotify Web API — optional (metadata enrichment)

1. Log in at <https://developer.spotify.com/dashboard> → **Create app**.
2. Redirect URI: `http://127.0.0.1:4000/callback` (required by the form, unused — we use client credentials).
3. APIs used: **Web API**. Open **Settings** → copy Client ID and Client Secret.

→ `apps/api/.env`: `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`

> Spotify removed Recommendations, Related Artists, Audio Features and editorial playlists for
> new apps (Nov 2024). Sonara uses Spotify for metadata only; charts come from Deezer and
> recommendations from Sonara's own engine.

### Audius — optional, no key needed

Works out of the box. Optionally register at <https://audius.co/settings> → **Developer Apps** for an API key.

→ `apps/api/.env`: `AUDIUS_APP_NAME` (any identifier), `AUDIUS_API_KEY` (optional)

### MusicBrainz / Cover Art Archive — no key

MusicBrainz requires a meaningful User-Agent including contact info you control.

→ `apps/api/.env`: `MUSICBRAINZ_USER_AGENT=Sonara/0.1 (https://your-site.example or you@example.com)`

### Deezer, LRCLIB — nothing to configure.

## 6. Google OAuth — optional ("Continue with Google")

1. <https://console.cloud.google.com> → create a project.
2. **APIs & Services → OAuth consent screen**: External, add app name + support email, scopes `openid email profile`.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorised JavaScript origins: `http://localhost:5173`
   - Authorised redirect URIs: `http://localhost:4000/api/auth/google/callback`
4. Copy Client ID + Secret.

→ `apps/api/.env`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`

## 7. Object storage — optional locally, required for admin uploads in production

### Cloudflare R2 (recommended — no egress fees)

1. Cloudflare dashboard → **R2** → **Create bucket** (e.g. `sonara-media`).
2. **R2 → Manage R2 API Tokens → Create API token** with _Object Read & Write_ on that bucket.
3. Note the **Access Key ID**, **Secret Access Key** and the S3 endpoint
   `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
4. (Optional) Bucket → **Settings → Custom Domains** to serve public artwork via CDN.
5. Bucket → **Settings → CORS policy**: allow `GET, HEAD` from your web origin(s).

→ `apps/api/.env`: `S3_ENDPOINT`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_PUBLIC_URL`

Any S3-compatible service (AWS S3, Backblaze B2, Wasabi) works with the same variables.

## 8. Run it

```bash
cp apps/api/.env.example apps/api/.env   # then fill in values
cp apps/web/.env.example apps/web/.env
pnpm dev            # web on :5173, API on :4000
```

| Command           | What it does                                         |
| ----------------- | ---------------------------------------------------- |
| `pnpm lint`       | ESLint (type-aware), zero warnings allowed           |
| `pnpm typecheck`  | `tsc` across all workspaces                          |
| `pnpm test`       | Vitest unit/integration tests                        |
| `pnpm test:e2e`   | Playwright: Chromium, Firefox, WebKit, Pixel, iPhone |
| `pnpm build`      | Production builds                                    |
| `pnpm db:migrate` | Apply Prisma migrations (`DIRECT_URL`)               |
| `pnpm db:seed`    | Idempotent catalog seed                              |
| `pnpm db:studio`  | Browse the database in Prisma Studio                 |

---

## 9. Hosted services (production)

| Concern      | Service                             | Env var(s) → `apps/api/.env` unless noted                          |
| ------------ | ----------------------------------- | ------------------------------------------------------------------ |
| Postgres     | **Supabase** (see §2)               | `DATABASE_URL` (transaction pooler), `DIRECT_URL` (session pooler) |
| Redis        | **Upstash**                         | `REDIS_URL` (`rediss://…`, TLS)                                    |
| Media + CDN  | **Cloudflare R2**                   | `S3_*`, `CDN_PUBLIC_URL`                                           |
| Web frontend | Cloudflare Pages / Vercel / Netlify | `VITE_API_URL`, `VITE_WS_URL`, `VITE_APP_URL` (web env)            |
| API          | _to be confirmed_ (see note)        | all of `apps/api/.env`, plus `WEB_ORIGINS`, `API_PUBLIC_URL`       |

**Supabase in production:** use a separate project from development. Run `pnpm db:migrate`
from CI or your deploy step before starting the new API version.

**CI test database (optional):** create another Supabase project and add repository secrets
`CI_DATABASE_URL` (transaction pooler) and `CI_DIRECT_URL` (session pooler). The CI `database`
job then migrates and seeds it on every push; without the secrets the job is skipped.

**Upstash:** <https://console.upstash.com> → Create Redis database → copy the `rediss://` URL → `REDIS_URL`.

**Google OAuth in production:** add your production web origin and
`https://<api-host>/api/auth/google/callback` to the OAuth client.

> **API hosting note:** the spec rules out manual servers and Docker. Git-based Node hosts
> (e.g. Render or Railway native Node runtimes) satisfy this; the choice will be confirmed in
> the deployment phase.
