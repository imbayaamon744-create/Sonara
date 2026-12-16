import { Inject, Injectable } from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';
import { errors, jwtVerify, SignJWT } from 'jose';
import { SECRETS } from '../../config/config.module.js';
import type { Secrets } from '../../config/env.js';
import type { PlanTier, Role } from '../../generated/prisma/enums.js';
import { ACCESS_TTL_SECONDS, type AuthPrincipal } from './auth.types.js';

const ISSUER = 'sonara-api';
const AUDIENCE = 'sonara-web';

export class AccessTokenError extends Error {
  constructor(readonly expired: boolean) {
    super(expired ? 'Access token expired' : 'Invalid access token');
  }
}

@Injectable()
export class TokenService {
  constructor(@Inject(SECRETS) private readonly secrets: Secrets) {}

  async signAccess(p: AuthPrincipal, now = Date.now()): Promise<string> {
    const iat = Math.floor(now / 1000);
    return new SignJWT({ role: p.role, plan: p.plan, fam: p.sessionFamily })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(p.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(iat)
      .setExpirationTime(iat + ACCESS_TTL_SECONDS)
      .sign(this.secrets.jwtAccess);
  }

  async verifyAccess(token: string, now = Date.now()): Promise<AuthPrincipal> {
    try {
      const { payload } = await jwtVerify(token, this.secrets.jwtAccess, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        currentDate: new Date(now),
      });
      if (typeof payload.sub !== 'string' || typeof payload.fam !== 'string') {
        throw new AccessTokenError(false);
      }
      return {
        userId: payload.sub,
        role: payload.role as Role,
        plan: payload.plan as PlanTier,
        sessionFamily: payload.fam,
      };
    } catch (e) {
      if (e instanceof AccessTokenError) throw e;
      throw new AccessTokenError(e instanceof errors.JWTExpired);
    }
  }

  /** Opaque, high-entropy refresh token (never stored — only its keyed hash is). */
  newRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /** Keyed hash so a leaked sessions table alone can't be used to mint tokens. */
  hashRefreshToken(token: string): string {
    return createHmac('sha256', this.secrets.refreshPepper).update(token).digest('base64url');
  }
}
