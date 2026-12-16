import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );

const optionalSecret = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

/**
 * All API configuration, validated once at boot. Provider keys are optional:
 * a missing key disables that adapter instead of crashing the app.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    API_PUBLIC_URL: z.url().default('http://localhost:4000'),
    WEB_ORIGINS: csv,
    /** Where OAuth flows return to. Defaults to the first WEB_ORIGINS entry. */
    WEB_APP_URL: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.url().optional(),
    ),
    /** Optional parent domain for auth cookies when web and API are on sibling subdomains. */
    COOKIE_DOMAIN: optionalSecret,
    /** Postgres pool size per API instance. */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    /** Test-only escape hatch (browser E2E signs up many users from one IP). Rejected in production. */
    RATE_LIMIT_DISABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),

    // Data stores (required from the Database phase onward)
    DATABASE_URL: optionalSecret,
    DIRECT_URL: optionalSecret,
    /** Optional CA certificate (PEM text or file path) to fully verify the Postgres TLS chain. */
    DATABASE_SSL_CA: optionalSecret,
    REDIS_URL: optionalSecret,

    // Auth
    JWT_ACCESS_SECRET: optionalSecret,
    JWT_REFRESH_SECRET: optionalSecret,
    COOKIE_SECRET: optionalSecret,
    CSRF_SECRET: optionalSecret,
    GOOGLE_CLIENT_ID: optionalSecret,
    GOOGLE_CLIENT_SECRET: optionalSecret,
    GOOGLE_CALLBACK_URL: optionalSecret,

    // Music providers
    SPOTIFY_CLIENT_ID: optionalSecret,
    SPOTIFY_CLIENT_SECRET: optionalSecret,
    JAMENDO_CLIENT_ID: optionalSecret,
    AUDIUS_APP_NAME: z.string().default('sonara-dev'),
    AUDIUS_API_KEY: optionalSecret,
    MUSICBRAINZ_USER_AGENT: optionalSecret,

    // Object storage (S3-compatible: Cloudflare R2, AWS S3, Backblaze B2, MinIO…)
    S3_ENDPOINT: optionalSecret,
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: optionalSecret,
    S3_ACCESS_KEY_ID: optionalSecret,
    S3_SECRET_ACCESS_KEY: optionalSecret,
    CDN_PUBLIC_URL: optionalSecret,
    SIGNED_URL_TTL: z.coerce.number().int().min(30).max(86_400).default(3600),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      for (const key of [
        'DATABASE_URL',
        'REDIS_URL',
        'JWT_ACCESS_SECRET',
        'JWT_REFRESH_SECRET',
        'COOKIE_SECRET',
        'CSRF_SECRET',
      ] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required in production`,
          });
      }
      if (env.WEB_ORIGINS.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['WEB_ORIGINS'],
          message: 'WEB_ORIGINS is required in production',
        });
      }
      if (env.RATE_LIMIT_DISABLED) {
        ctx.addIssue({
          code: 'custom',
          path: ['RATE_LIMIT_DISABLED'],
          message: 'Rate limiting cannot be disabled in production',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export interface Secrets {
  jwtAccess: Uint8Array;
  refreshPepper: string;
  cookie: string;
  csrf: string;
}

/**
 * Required in production (enforced by envSchema). In development/test, missing secrets are
 * replaced by random per-process values so the app runs out of the box — sessions simply
 * don't survive restarts.
 */
export function resolveSecrets(env: Env, random: (n: number) => string): Secrets {
  const pick = (v: string | undefined) => v ?? random(48);
  return {
    jwtAccess: new TextEncoder().encode(pick(env.JWT_ACCESS_SECRET)),
    refreshPepper: pick(env.JWT_REFRESH_SECRET),
    cookie: pick(env.COOKIE_SECRET),
    csrf: pick(env.CSRF_SECRET),
  };
}

export const DEV_WEB_ORIGINS = ['http://localhost:5173', 'http://localhost:4173'];

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const env = result.data;
  if (env.WEB_ORIGINS.length === 0 && env.NODE_ENV !== 'production') {
    env.WEB_ORIGINS = DEV_WEB_ORIGINS;
  }
  env.WEB_APP_URL ??= env.WEB_ORIGINS[0] ?? 'http://localhost:5173';
  return env;
}

/** Which optional integrations are configured — used to enable/disable adapters. */
export function featureFlags(env: Env) {
  return {
    database: !!env.DATABASE_URL,
    redis: !!env.REDIS_URL,
    googleOAuth: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    spotify: !!(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET),
    deezer: true,
    jamendo: !!env.JAMENDO_CLIENT_ID,
    audius: true,
    musicbrainz: true,
    storage: !!(
      env.S3_ENDPOINT &&
      env.S3_BUCKET &&
      env.S3_ACCESS_KEY_ID &&
      env.S3_SECRET_ACCESS_KEY
    ),
  } as const;
}
export type FeatureFlags = ReturnType<typeof featureFlags>;
