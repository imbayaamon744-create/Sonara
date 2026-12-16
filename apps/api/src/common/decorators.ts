import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Role } from '../generated/prisma/enums.js';
import type { AuthPrincipal } from '../modules/auth/auth.types.js';

export const IS_PUBLIC = 'sonara:isPublic';
/** Route does not require authentication (the principal is still attached if present). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'sonara:roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const SKIP_CSRF = 'sonara:skipCsrf';
/** Only for endpoints that cannot carry the header (e.g. top-level OAuth redirects). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthPrincipal | undefined =>
    ctx.switchToHttp().getRequest<{ user?: AuthPrincipal }>().user,
);
