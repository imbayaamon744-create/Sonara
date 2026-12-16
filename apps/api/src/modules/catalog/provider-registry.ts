import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';
import type { ProviderKey } from './catalog.types.js';
import type { MusicProvider } from './music-provider.js';
import {
  AudiusProvider,
  DeezerProvider,
  JamendoProvider,
  LocalLibraryProvider,
  MusicBrainzProvider,
  SpotifyProvider,
} from './providers/adapters.js';

const HEALTH_TTL_MS = 60_000;
const PING_TIMEOUT_MS = 5_000;

/** Prisma `Provider` enum ↔ adapter key. */
export const PROVIDER_BY_ENUM = {
  DEEZER: 'deezer',
  AUDIUS: 'audius',
  JAMENDO: 'jamendo',
  SPOTIFY: 'spotify',
  MUSICBRAINZ: 'musicbrainz',
  LOCAL: 'local',
} as const satisfies Record<string, ProviderKey>;

/**
 * Builds every adapter from env. Adapters whose keys are missing report `enabled = false`
 * and are skipped by `enabled()` — the app keeps working with whatever is configured.
 */
@Injectable()
export class ProviderRegistry {
  private readonly logger = new Logger(ProviderRegistry.name);
  private readonly providers: Map<ProviderKey, MusicProvider>;
  private health: { at: number; result: Record<string, 'up' | 'down' | 'disabled'> } | null = null;

  constructor(@Inject(ENV) env: Env) {
    const list: MusicProvider[] = [
      new DeezerProvider(),
      new AudiusProvider(env.AUDIUS_APP_NAME),
      new JamendoProvider(env.JAMENDO_CLIENT_ID),
      new SpotifyProvider(env.SPOTIFY_CLIENT_ID, env.SPOTIFY_CLIENT_SECRET),
      new MusicBrainzProvider(env.MUSICBRAINZ_USER_AGENT),
      new LocalLibraryProvider(env),
    ];
    this.providers = new Map(list.map((p) => [p.key, p]));
    const off = list.filter((p) => !p.enabled).map((p) => p.key);
    if (off.length) this.logger.log(`Providers disabled (missing keys): ${off.join(', ')}`);
  }

  /** Test hook: replace an adapter. */
  register(p: MusicProvider): void {
    this.providers.set(p.key, p);
  }

  get(key: ProviderKey): MusicProvider | null {
    const p = this.providers.get(key);
    return p?.enabled ? p : null;
  }

  enabled(): MusicProvider[] {
    return [...this.providers.values()].filter((p) => p.enabled);
  }

  /** Live probe of every adapter, cached for a minute so /health stays cheap. */
  async healthChecks(): Promise<Record<string, 'up' | 'down' | 'disabled'>> {
    if (this.health && Date.now() - this.health.at < HEALTH_TTL_MS) return this.health.result;
    const entries = await Promise.all(
      [...this.providers.values()].map(async (p) => {
        if (!p.enabled) return [p.key, 'disabled'] as const;
        try {
          const ok = await Promise.race([
            p.ping(),
            new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PING_TIMEOUT_MS)),
          ]);
          return [p.key, ok ? 'up' : 'down'] as const;
        } catch {
          return [p.key, 'down'] as const;
        }
      }),
    );
    const result = Object.fromEntries(entries.map(([k, v]) => [k === 'local' ? 'storage' : k, v]));
    this.health = { at: Date.now(), result };
    return result;
  }
}
