/**
 * Promotes (or demotes) an existing account:
 *   pnpm --filter @sonara/api admin:grant someone@example.com
 *   pnpm --filter @sonara/api admin:grant someone@example.com --revoke
 * The change reaches the user's session at their next token refresh (≤ 15 min) or sign-in.
 */
import { existsSync } from 'node:fs';
import { createPrismaClient, loadCa } from '../../src/infra/prisma/create-client.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const email = process.argv[2]?.trim().toLowerCase();
const revoke = process.argv.includes('--revoke');
if (!email || !email.includes('@')) {
  console.error('Usage: pnpm admin:grant <email> [--revoke]');
  process.exit(1);
}
const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL in apps/api/.env first.');
  process.exit(1);
}

const db = createPrismaClient(url, loadCa(process.env.DATABASE_SSL_CA), 1);
try {
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    console.error(`No account with the email ${email}. Sign up in the app first.`);
    process.exitCode = 1;
  } else {
    await db.user.update({ where: { id: user.id }, data: { role: revoke ? 'USER' : 'ADMIN' } });
    console.warn(`✔ ${email} is now ${revoke ? 'a regular user' : 'an admin'}.`);
  }
} finally {
  await db.$disconnect();
}
