/**
 * Computes BlurHash placeholders for artwork that doesn't have one yet (albums, artists,
 * playlists, podcasts). Safe to re-run; only missing rows are processed.
 *   pnpm --filter @sonara/api db:blurhash            # all missing (default cap 2000 per kind)
 *   BLURHASH_LIMIT=200 pnpm --filter @sonara/api db:blurhash
 * Image URLs come from the catalog providers; only public http(s) hosts are fetched.
 */
import { existsSync } from 'node:fs';
import { encode } from 'blurhash';
import sharp from 'sharp';
import { assertPublicUrl } from '../../src/lib/safe-url.js';
import { createPrismaClient, loadCa } from '../../src/infra/prisma/create-client.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const LIMIT = Number(process.env.BLURHASH_LIMIT ?? 2000);
const CONCURRENCY = Number(process.env.BLURHASH_CONCURRENCY ?? 6);
const MAX_BYTES = 5 * 1024 * 1024;

export async function blurhashFor(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  await assertPublicUrl(url);
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) throw new Error('image too large');
  const { data, info } = await sharp(buf)
    .resize(32, 32, { fit: 'cover' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return encode(new Uint8ClampedArray(data), info.width, info.height, 4, 3);
}

async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

async function main(): Promise<void> {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL in apps/api/.env first.');
  const db = createPrismaClient(url, loadCa(process.env.DATABASE_SSL_CA), CONCURRENCY + 1);
  const where = { imageBlurhash: null, imageUrl: { not: null } } as const;
  const select = { id: true, imageUrl: true } as const;
  try {
    const kinds = [
      [
        'albums',
        db.album.findMany({ where, select, take: LIMIT }),
        (id: string, h: string) => db.album.update({ where: { id }, data: { imageBlurhash: h } }),
      ],
      [
        'artists',
        db.artist.findMany({ where, select, take: LIMIT }),
        (id: string, h: string) => db.artist.update({ where: { id }, data: { imageBlurhash: h } }),
      ],
      [
        'playlists',
        db.playlist.findMany({ where, select, take: LIMIT }),
        (id: string, h: string) =>
          db.playlist.update({ where: { id }, data: { imageBlurhash: h } }),
      ],
      [
        'podcasts',
        db.podcast.findMany({ where, select, take: LIMIT }),
        (id: string, h: string) => db.podcast.update({ where: { id }, data: { imageBlurhash: h } }),
      ],
    ] as const;
    for (const [name, rowsP, save] of kinds) {
      const rows = await rowsP;
      let ok = 0;
      let failed = 0;
      await pool(rows, CONCURRENCY, async (row) => {
        try {
          await save(row.id, await blurhashFor(row.imageUrl!));
          ok++;
        } catch {
          failed++;
        }
      });
      console.warn(
        `✔ ${name}: ${ok} placeholders added${failed ? `, ${failed} images unavailable` : ''}`,
      );
    }
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.includes('backfill-blurhash')) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
