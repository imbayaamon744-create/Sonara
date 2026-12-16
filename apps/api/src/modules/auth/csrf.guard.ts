import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_ERROR_CODES } from '@sonara/shared';
import type { FastifyRequest } from 'fastify';
import { SKIP_CSRF } from '../../common/decorators.js';
import { ENV, SECRETS } from '../../config/config.module.js';
import type { Env, Secrets } from '../../config/env.js';
import { CSRF_COOKIE } from './auth.types.js';
import { verifyCsrfToken } from './csrf.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global CSRF protection for state-changing requests:
 *  1. If the browser sent an Origin header, it must be an allowed web origin (or the API itself).
 *  2. The X-CSRF-Token header must match the signed token in the httpOnly CSRF cookie.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowed: Set<string>;

  constructor(
    private readonly reflector: Reflector,
    @Inject(SECRETS) private readonly secrets: Secrets,
    @Inject(ENV) env: Env,
  ) {
    this.allowed = new Set([...env.WEB_ORIGINS, new URL(env.API_PUBLIC_URL).origin]);
  }

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, [ctx.getHandler(), ctx.getClass()]))
      return true;

    const origin = req.headers.origin;
    if (origin && !this.allowed.has(origin)) this.reject('Cross-origin request blocked');

    const header = req.headers['x-csrf-token'];
    const token = Array.isArray(header) ? header[0] : header;
    if (!verifyCsrfToken(this.secrets.csrf, token, req.cookies?.[CSRF_COOKIE])) {
      this.reject('Missing or invalid CSRF token — refresh the page and try again');
    }
    return true;
  }

  private reject(message: string): never {
    throw new ForbiddenException({ message, code: AUTH_ERROR_CODES.csrfInvalid });
  }
}
