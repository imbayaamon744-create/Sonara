import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AUTH_ERROR_CODES } from '@sonara/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { REFRESH_RACE_GRACE_MS, REFRESH_TTL_SECONDS, type RequestMeta } from './auth.types.js';
import { TokenService } from './token.service.js';

export interface IssuedSession {
  refreshToken: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
}

const invalid = () =>
  new UnauthorizedException({
    message: 'Session expired — please sign in again',
    code: AUTH_ERROR_CODES.refreshInvalid,
  });

/**
 * Refresh-token sessions with rotation and reuse detection.
 * Every refresh creates a new row in the same family and marks the old one rotated.
 * Presenting a rotated token again (outside a short multi-tab grace window) means it was
 * stolen or replayed, so the entire family is revoked.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  async create(
    userId: string,
    meta: RequestMeta,
    familyId: string = randomUUID(),
  ): Promise<IssuedSession> {
    const refreshToken = this.tokens.newRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);
    await this.prisma.session.create({
      data: {
        userId,
        familyId,
        refreshTokenHash: this.tokens.hashRefreshToken(refreshToken),
        userAgent: meta.userAgent?.slice(0, 512),
        ipAddress: meta.ip,
        expiresAt,
      },
    });
    return { refreshToken, userId, familyId, expiresAt };
  }

  async rotate(refreshToken: string, meta: RequestMeta, now = new Date()): Promise<IssuedSession> {
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(refreshToken) },
    });
    if (!session || session.revokedAt || session.expiresAt <= now) throw invalid();

    if (session.rotatedAt) {
      if (now.getTime() - session.rotatedAt.getTime() <= REFRESH_RACE_GRACE_MS) {
        // Another tab refreshed a moment ago; its new cookie is already in the browser.
        throw raced();
      }
      await this.revokeFamily(session.familyId, now);
      throw invalid();
    }

    // Compare-and-set so two simultaneous rotations can't both succeed.
    const claimed = await this.prisma.session.updateMany({
      where: { id: session.id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: now, lastUsedAt: now },
    });
    if (claimed.count !== 1) {
      throw raced();
    }
    return this.create(session.userId, meta, session.familyId);
  }

  /** Revokes the session family the given refresh token belongs to (this device). */
  async revokeByToken(refreshToken: string, now = new Date()): Promise<void> {
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(refreshToken) },
      select: { familyId: true },
    });
    if (session) await this.revokeFamily(session.familyId, now);
  }

  async revokeFamily(familyId: string, now = new Date()): Promise<void> {
    await this.prisma.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async revokeAllForUser(userId: string, now = new Date()): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async isFamilyActive(familyId: string): Promise<boolean> {
    const live = await this.prisma.session.count({
      where: { familyId, revokedAt: null, rotatedAt: null },
    });
    return live > 0;
  }
}

/** 409, not 401: a concurrent refresh (another tab) won — the client should just retry with its new cookie. */
function raced(): ConflictException {
  return new ConflictException({
    message: 'Refresh already in progress',
    code: AUTH_ERROR_CODES.refreshRace,
  });
}
