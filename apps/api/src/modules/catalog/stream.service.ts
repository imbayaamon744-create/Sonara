import { HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { StreamResponse } from '@sonara/shared';
import { CacheService } from '../../infra/cache/cache.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AUDIO_QUALITY_ORDER, type AudioQuality, type ResolvedStream } from './music-provider.js';
import { PROVIDER_BY_ENUM, ProviderRegistry } from './provider-registry.js';

/** Highest quality each plan may stream. */
export const PLAN_MAX_QUALITY: Record<'FREE' | 'PREMIUM', AudioQuality> = {
  FREE: 'normal',
  PREMIUM: 'very_high',
};

export function effectiveQuality(
  requested: AudioQuality | undefined,
  plan: 'FREE' | 'PREMIUM',
): AudioQuality {
  const max = PLAN_MAX_QUALITY[plan];
  const want = requested ?? max;
  return AUDIO_QUALITY_ORDER.indexOf(want) > AUDIO_QUALITY_ORDER.indexOf(max) ? max : want;
}

/** Stream URLs are cached until shortly before they expire (max 30 min). */
const MAX_CACHE_S = 30 * 60;
const EXPIRY_MARGIN_S = 60;

/**
 * Resolves a fresh, short-lived audio URL at play time. Order: the track's own source
 * (full stream if available) → Deezer 30 s preview as a graceful fallback.
 */
@Injectable()
export class StreamService {
  private readonly logger = new Logger(StreamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProviderRegistry,
    private readonly cache: CacheService,
  ) {}

  async resolve(trackId: string, quality: AudioQuality): Promise<StreamResponse> {
    const key = `stream:${trackId}:${quality}`;
    const cached = await this.cache.get<StreamResponse>(key);
    if (cached && Date.parse(cached.expiresAt) - Date.now() > EXPIRY_MARGIN_S * 1000) return cached;

    const t = await this.prisma.track.findUnique({
      where: { id: trackId },
      select: {
        id: true,
        streamKind: true,
        audioSource: true,
        audioRef: true,
        localAudioKey: true,
        deezerId: true,
        takenDownAt: true,
      },
    });
    if (!t) throw new NotFoundException('Track not found');
    if (t.takenDownAt) {
      await this.cache.del(key);
      throw new NotFoundException({
        message: 'This track isn’t available to play right now.',
        code: 'NOT_PLAYABLE',
      });
    }

    const attempts: { provider: keyof typeof PROVIDER_BY_ENUM; ref: string }[] = [];
    if (t.localAudioKey) attempts.push({ provider: 'LOCAL', ref: t.localAudioKey });
    if (t.audioSource && t.audioRef && t.audioSource !== 'LOCAL')
      attempts.push({ provider: t.audioSource, ref: t.audioRef });
    if (t.deezerId && t.audioSource !== 'DEEZER')
      attempts.push({ provider: 'DEEZER', ref: t.deezerId });

    for (const a of attempts) {
      const provider = this.providers.get(PROVIDER_BY_ENUM[a.provider]);
      if (!provider) continue;
      let s: ResolvedStream | null = null;
      try {
        s = await provider.getStreamUrl(a.ref, quality);
      } catch (e) {
        this.logger.warn(
          `Stream resolve via ${a.provider} failed for ${trackId}: ${(e as Error).message}`,
        );
      }
      if (!s) continue;
      const res: StreamResponse = {
        trackId,
        url: s.url,
        kind: s.kind,
        protocol: s.protocol,
        mimeType: s.mimeType,
        expiresAt: s.expiresAt.toISOString(),
        durationMs: s.durationMs,
      };
      const ttl = Math.min(
        MAX_CACHE_S,
        Math.floor((s.expiresAt.getTime() - Date.now()) / 1000) - EXPIRY_MARGIN_S,
      );
      if (ttl > 0) await this.cache.set(key, res, ttl);
      // Keep the catalog honest: a "FULL" track that only resolves to a preview is downgraded.
      if (s.kind === 'PREVIEW' && t.streamKind === 'FULL' && a.provider === 'DEEZER') {
        this.logger.warn(`Track ${trackId} fell back to a preview`);
      }
      return res;
    }
    throw new HttpException(
      { message: 'This track isn’t available to play right now.', code: 'NOT_PLAYABLE' },
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}
