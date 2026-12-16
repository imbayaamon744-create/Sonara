// Starts a disposable Sonara API for browser E2E tests:
//   embedded Postgres (Prisma dev server, PGlite) → migrations → built API on E2E_API_PORT.
// No Docker, no local database install. Requires `pnpm --filter @sonara/api build` first.
// Redis is intentionally absent: rate limiting falls back to in-memory.
import { startPrismaDevServer } from '@prisma/dev';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.E2E_API_PORT ?? 4100);
const webOrigin = process.env.E2E_WEB_ORIGIN ?? 'http://localhost:4173';

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port: p } = srv.address();
      srv.close(() => resolve(p));
    });
  });

const db = await startPrismaDevServer({
  name: `sonara-e2e-${process.pid}`,
  persistenceMode: 'stateless',
  port: await freePort(),
  databasePort: await freePort(),
  shadowDatabasePort: await freePort(),
  streamsPort: await freePort(),
});
const url = db.database.connectionString;

const migrations = join(here, '../prisma/migrations');
const client = new pg.Client({ connectionString: url });
await client.connect();
for (const dir of readdirSync(migrations, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()) {
  await client.query(readFileSync(join(migrations, dir, 'migration.sql'), 'utf8'));
}
await client.end();

const { createApp } = await import('../dist/bootstrap.js');
const { parseEnv } = await import('../dist/config/env.js');
const env = parseEnv({
  NODE_ENV: 'test',
  PORT: String(port),
  API_PUBLIC_URL: `http://localhost:${port}`,
  WEB_ORIGINS: webOrigin,
  WEB_APP_URL: webOrigin,
  DATABASE_URL: url,
  DATABASE_POOL_MAX: '1',
  RATE_LIMIT_DISABLED: 'true',
});
const app = await createApp(env, { redis: null });

// ── Offline catalog: fixture tracks + fake providers (no network in E2E) ──────
const { ProviderRegistry } = await import('../dist/modules/catalog/provider-registry.js');
const { CatalogImporter } = await import('../dist/modules/catalog/catalog.importer.js');
const { BaseProvider } = await import('../dist/modules/catalog/music-provider.js');
const persist = await import('../dist/modules/catalog/catalog.persist.js');
const { PrismaService } = await import('../dist/infra/prisma/prisma.service.js');

const AUDIO_BASE = `http://localhost:${port}/e2e-audio`;
const TONE_SECONDS = Number(process.env.E2E_TONE_SECONDS ?? 6);

class OfflineProvider extends BaseProvider {
  constructor(key, kind) {
    super();
    this.key = key;
    this.enabled = true;
    this.kind = kind;
  }
  getStreamUrl(ref) {
    return Promise.resolve({
      url: `${AUDIO_BASE}/${encodeURIComponent(ref)}.wav`,
      kind: this.kind,
      protocol: 'progressive',
      mimeType: 'audio/wav',
      expiresAt: new Date(Date.now() + 3600_000),
      durationMs: this.kind === 'PREVIEW' ? TONE_SECONDS * 1000 : null,
    });
  }
  ping() {
    return Promise.resolve(true);
  }
}
class DisabledProvider extends BaseProvider {
  constructor(key) {
    super();
    this.key = key;
    this.enabled = false;
  }
  ping() {
    return Promise.resolve(false);
  }
}

await app.init();
const registry = app.get(ProviderRegistry);
registry.register(new OfflineProvider('audius', 'FULL'));
registry.register(new OfflineProvider('deezer', 'PREVIEW'));
for (const k of ['jamendo', 'spotify', 'musicbrainz', 'local'])
  registry.register(new DisabledProvider(k));

const prisma = app.get(PrismaService);
await persist.seedPlans(prisma);
const genreIds = await persist.seedGenres(prisma);
const fixture = (title, artist, genre, n, opts = {}) => {
  const source = opts.preview ? 'deezer' : 'audius';
  const a = { name: artist, imageUrl: null, verified: false, ids: { [source]: `ar-${artist}` } };
  const albumTitle = opts.album ?? `${title} (Single)`;
  return {
    title,
    durationMs: TONE_SECONDS * 1000,
    isrc: null,
    explicit: !!opts.explicit,
    popularity: 100 - n,
    bpm: null,
    trackNumber: opts.trackNumber ?? 1,
    discNumber: 1,
    ids: { [source]: `t-${n}` },
    artists: [a],
    album: {
      title: albumTitle,
      imageUrl: null,
      releaseDate: `2026-0${(n % 9) + 1}-01`,
      albumType: opts.album ? 'ALBUM' : 'SINGLE',
      ids: { [source]: `al-${albumTitle}` },
      artists: [a],
    },
    stream: { kind: opts.preview ? 'PREVIEW' : 'FULL', source, ref: `t-${n}` },
    genres: [genre],
  };
};
const tracks = [
  fixture('Midnight City', 'Neon Harbor', 'electronic', 1, {
    album: 'Night Drive',
    trackNumber: 1,
  }),
  fixture('Ocean Lights', 'Neon Harbor', 'electronic', 2, { album: 'Night Drive', trackNumber: 2 }),
  fixture('Pulse', 'Neon Harbor', 'electronic', 3, { album: 'Night Drive', trackNumber: 3 }),
  fixture('Glass Rivers', 'Aurora Vale', 'electronic', 4),
  fixture('Velvet Sky', 'Aurora Vale', 'pop', 5),
  fixture('Copper Moon', 'Kilo Drift', 'house', 6),
  fixture('Saturday Swing', 'Blue Note Trio', 'jazz', 7),
  fixture('Late Night Bebop', 'Blue Note Trio', 'jazz', 8),
  fixture('Paper Hearts', 'Mira Lane', 'pop', 9, { explicit: true }),
  fixture('Preview Parade', 'Chart Star', 'pop', 10, { preview: true }),
  fixture('Rainy Window', 'Lo Fi Fox', 'lofi', 11),
  fixture('Study Session', 'Lo Fi Fox', 'lofi', 12),
];
await app.get(CatalogImporter).importTracks(tracks);
await persist.seedSystemPlaylists(prisma, genreIds, ['t-1', 't-4', 't-9', 't-10']);

// Lyrics (LRCLIB) and podcast feeds: offline fixtures.
const { LyricsService } = await import('../dist/modules/lyrics/lyrics.service.js');
app.get(LyricsService).fetchImpl = (input) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.includes('/api/get?') && u.includes('Midnight'))
    return Promise.resolve(
      Response.json({
        trackName: 'Midnight City',
        artistName: 'Neon Harbor',
        duration: 6,
        instrumental: false,
        plainLyrics: 'Neon lights are calling\nCity never sleeping\nMidnight comes alive',
        syncedLyrics:
          '[00:00.20]Neon lights are calling\n[00:02.00]City never sleeping\n[00:04.00]Midnight comes alive',
      }),
    );
  if (u.includes('/api/get?')) return Promise.resolve(Response.json({}, { status: 404 }));
  return Promise.resolve(Response.json([]));
};
const { PodcastsService } = await import('../dist/modules/podcasts/podcasts.service.js');
const podcasts = app.get(PodcastsService);
const FEED = `<?xml version="1.0"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
<title>Night Signals</title><itunes:author>Harbor Radio</itunes:author><description>Stories after dark.</description>
<itunes:category text="Music"/>
<item><title>Episode 2: Static</title><guid>ep-2</guid><pubDate>Tue, 10 Nov 2026 10:00:00 GMT</pubDate>
<enclosure url="${AUDIO_BASE}/episode-2.wav" type="audio/wav" length="1"/><itunes:duration>${TONE_SECONDS}</itunes:duration>
<description>&lt;p&gt;Notes about &lt;a href="https://example.com"&gt;static&lt;/a&gt;.&lt;/p&gt;</description></item>
<item><title>Episode 1: Hello</title><guid>ep-1</guid><pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
<enclosure url="${AUDIO_BASE}/episode-1.wav" type="audio/wav" length="1"/><itunes:duration>${TONE_SECONDS}</itunes:duration></item>
</channel></rss>`;
podcasts.fetchImpl = () =>
  Promise.resolve(new Response(FEED, { headers: { 'content-type': 'application/rss+xml' } }));
await podcasts.importFeed('http://93.184.216.34/e2e-feed.xml');

// Generated tone served with Range support so seeking works in every browser.
const tone = makeTone(TONE_SECONDS);
const fastify = app.getHttpAdapter().getInstance();
fastify.get('/e2e-audio/:file', (req, reply) => {
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
  void reply
    .header('Accept-Ranges', 'bytes')
    .header('Content-Type', 'audio/wav')
    .header('Access-Control-Allow-Origin', '*')
    .header('Cross-Origin-Resource-Policy', 'cross-origin');
  if (!range) return reply.header('Content-Length', tone.length).send(tone);
  const start = range[1] ? Number(range[1]) : 0;
  const end = range[2] ? Math.min(Number(range[2]), tone.length - 1) : tone.length - 1;
  return reply
    .code(206)
    .header('Content-Range', `bytes ${start}-${end}/${tone.length}`)
    .header('Content-Length', end - start + 1)
    .send(tone.subarray(start, end + 1));
});

function makeTone(seconds, rate = 8000, freq = 440) {
  const samples = seconds * rate;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 3000), 44 + i * 2);
  return buf;
}

// 'localhost' makes Fastify bind both 127.0.0.1 and ::1 (browsers may resolve either).
await app.listen({ port, host: 'localhost' });
console.log(
  `[e2e] Sonara API on http://localhost:${port} (db ${url.replace(/\/\/[^@]*@/, '//***@')})`,
);

const shutdown = async () => {
  await app.close().catch(() => undefined);
  await db.close().catch(() => undefined);
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
