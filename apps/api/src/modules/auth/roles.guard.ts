import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_ERROR_CODES } from '@sonara/shared';
import { ROLES } from '../../common/decorators.js';
import type { Role } from '../../generated/prisma/enums.js';
import type { AuthPrincipal } from './auth.types.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest<{ user?: AuthPrincipal }>().user;
    if (user && roles.includes(user.role)) return true;
    throw new ForbiddenException({
      message: 'You do not have access to this resource',
      code: AUTH_ERROR_CODES.forbidden,
    });
  }
}
