import { Controller, Get, Header, Query } from '@nestjs/common';
import { wrappedQuerySchema, type WrappedQuery, type WrappedSummary } from '@sonara/shared';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { WrappedService } from './wrapped.service.js';

@Controller('me/wrapped')
export class WrappedController {
  constructor(private readonly wrapped: WrappedService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=300')
  summary(
    @CurrentUser() user: AuthPrincipal,
    @Query(new ZodPipe(wrappedQuerySchema)) q: WrappedQuery,
  ): Promise<WrappedSummary> {
    return this.wrapped.summary(user.userId, q.tz, q.year);
  }
}
