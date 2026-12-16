import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_ERROR_CODES } from '@sonara/shared';
import type { FastifyRequest } from 'fastify';
import { IS_PUBLIC } from '../../common/decorators.js';
import { ACCESS_COOKIE, type AuthPrincipal } from './auth.types.js';
import { AccessTokenError, TokenService } from './token.service.js';

type Req = FastifyRequest & { user?: AuthPrincipal };

/** Global guard: every route requires a valid access token unless marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<Req>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);

    const header = req.headers.authorization;
    const token =
      req.cookies?.[ACCESS_COOKIE] ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);

    if (token) {
      try {
        req.user = await this.tokens.verifyAccess(token);
        return true;
      } catch (e) {
        if (isPublic) return true;
        const expired = e instanceof AccessTokenError && e.expired;
        throw new UnauthorizedException({
          message: expired ? 'Access token expired' : 'Not signed in',
          code: expired ? AUTH_ERROR_CODES.tokenExpired : AUTH_ERROR_CODES.unauthenticated,
        });
      }
    }
    if (isPublic) return true;
    throw new UnauthorizedException({
      message: 'Not signed in',
      code: AUTH_ERROR_CODES.unauthenticated,
    });
  }
}
