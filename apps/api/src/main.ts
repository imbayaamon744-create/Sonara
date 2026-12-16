import { existsSync } from 'node:fs';
import { createApp } from './bootstrap.js';
import { parseEnv } from './config/env.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const env = parseEnv();
const app = await createApp(env);
await app.listen({ port: env.PORT, host: env.HOST });
console.log(`Sonara API listening on ${await app.getUrl()} (public URL: ${env.API_PUBLIC_URL})`);
