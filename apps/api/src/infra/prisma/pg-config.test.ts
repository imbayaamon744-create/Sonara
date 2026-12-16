import { describe, expect, it } from 'vitest';
import { pgPoolConfig } from './pg-config.js';

describe('pgPoolConfig', () => {
  it('disables TLS for local databases', () => {
    const c = pgPoolConfig('postgresql://u:p@localhost:5432/db');
    expect(c.ssl).toBe(false);
  });

  it('strips sslmode/pgbouncer params and enables TLS for remote hosts', () => {
    const c = pgPoolConfig(
      'postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require',
    );
    expect(c.connectionString).toBe(
      'postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
    );
    expect(c.ssl).toEqual({ rejectUnauthorized: false });
  });

  it('verifies the server certificate when a CA is provided', () => {
    const c = pgPoolConfig('postgresql://u:p@db.example.com/postgres', 'PEM');
    expect(c.ssl).toEqual({ ca: 'PEM', rejectUnauthorized: true });
  });

  it('honours sslmode=disable', () => {
    expect(pgPoolConfig('postgresql://u:p@db.example.com/x?sslmode=disable').ssl).toBe(false);
  });
});
