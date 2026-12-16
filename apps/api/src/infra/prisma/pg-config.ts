import type { PoolConfig } from 'pg';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Builds a node-postgres pool config from a connection URL.
 *
 * TLS: node-postgres lets URL `sslmode` params override the `ssl` object, so we strip
 * them and set TLS explicitly:
 *  - local hosts → no TLS
 *  - remote hosts → TLS. If `caPem` is given (e.g. Supabase's CA certificate) the server
 *    certificate is fully verified; otherwise the connection is encrypted but unverified
 *    (Supabase's chain is not in Node's default trust store).
 */
export function pgPoolConfig(url: string, caPem?: string, max = 10): PoolConfig {
  const u = new URL(url);
  const sslmode = u.searchParams.get('sslmode');
  for (const p of [
    'sslmode',
    'sslcert',
    'sslkey',
    'sslrootcert',
    'pgbouncer',
    'connection_limit',
  ]) {
    u.searchParams.delete(p);
  }
  const local = LOCAL_HOSTS.has(u.hostname);
  const wantsTls = sslmode ? sslmode !== 'disable' : !local;
  return {
    connectionString: u.toString(),
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: wantsTls
      ? caPem
        ? { ca: caPem, rejectUnauthorized: true }
        : { rejectUnauthorized: false }
      : false,
  };
}
