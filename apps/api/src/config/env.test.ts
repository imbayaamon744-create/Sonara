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
});
