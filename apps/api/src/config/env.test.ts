import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DEV_WEB_ORIGINS, featureFlags, parseEnv } from './env.js';

describe('parseEnv', () => {
  it('applies sensible development defaults', () => {
    const env = parseEnv({});
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.WEB_ORIGINS).toEqual(DEV_WEB_ORIGINS);
  });

  it('parses and normalises the CORS allowlist', () => {
    const env = parseEnv({ WEB_ORIGINS: 'https://a.example/, https://b.example' });
    expect(env.WEB_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('treats blank keys as missing and disables those adapters', () => {
    const flags = featureFlags(parseEnv({ SPOTIFY_CLIENT_ID: '  ', JAMENDO_CLIENT_ID: 'abc' }));
    expect(flags.spotify).toBe(false);
    expect(flags.jamendo).toBe(true);
    expect(flags.deezer).toBe(true);
  });

  it('requires secrets in production', () => {
    expect(() => parseEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL is required/);
  });

  it('refuses to disable rate limiting in production', () => {
    expect(() => parseEnv({ NODE_ENV: 'production', RATE_LIMIT_DISABLED: 'true' })).toThrow(
      /Rate limiting cannot be disabled in production/,
    );
    expect(parseEnv({ NODE_ENV: 'test', RATE_LIMIT_DISABLED: 'true' }).RATE_LIMIT_DISABLED).toBe(
      true,
    );
    expect(parseEnv({ NODE_ENV: 'test' }).RATE_LIMIT_DISABLED).toBe(false);
  });

  it('treats blank optional values from a copied template as unset', () => {
    const env = parseEnv({ WEB_APP_URL: '', COOKIE_DOMAIN: '', REDIS_URL: '', WEB_ORIGINS: '' });
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.COOKIE_DOMAIN).toBeUndefined();
    expect(env.WEB_APP_URL).toBe('http://localhost:5173');
  });

  it('accepts the shipped .env.example as-is', () => {
    const template = parseDotenv(
      readFileSync(new URL('../../.env.example', import.meta.url), 'utf8'),
    );
    expect(() => parseEnv(template)).not.toThrow();
  });
});
