import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { pgPoolConfig } from './pg-config.js';

/** Resolves DATABASE_SSL_CA as inline PEM or a path to a PEM file. */
export function loadCa(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.includes('-----BEGIN') ? value : readFileSync(value, 'utf8');
}

export function createPrismaClient(url: string, caPem?: string, max?: number): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg(pgPoolConfig(url, caPem, max)) });
}
