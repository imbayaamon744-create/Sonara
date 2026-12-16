import { startPrismaDevServer, type Server } from '@prisma/dev';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import pg from 'pg';

const MIGRATIONS = join(import.meta.dirname, '../../prisma/migrations');

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() =>
        addr && typeof addr === 'object' ? resolve(addr.port) : reject(new Error('no port')),
      );
    });
  });
}

export interface TestDb {
  url: string;
  close(): Promise<void>;
}

/**
 * Starts a throwaway in-process Postgres (Prisma's PGlite-backed dev server) and applies
 * every migration. No Docker, no local install — used by API integration tests.
 */
export async function startTestDb(): Promise<TestDb> {
  const server: Server = await startPrismaDevServer({
    name: `sonara-test-${process.pid}-${Date.now()}`,
    persistenceMode: 'stateless',
    port: await freePort(),
    databasePort: await freePort(),
    shadowDatabasePort: await freePort(),
    streamsPort: await freePort(),
  });
  const url = server.database.connectionString;

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const dirs = readdirSync(MIGRATIONS, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const dir of dirs) {
      await client.query(readFileSync(join(MIGRATIONS, dir, 'migration.sql'), 'utf8'));
    }
  } finally {
    await client.end();
  }
  return { url, close: () => server.close() };
}
