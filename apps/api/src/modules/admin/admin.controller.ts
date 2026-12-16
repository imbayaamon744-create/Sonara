import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import {
  adminListQuerySchema,
  adminReportUpdateSchema,
  adminTrackUpdateSchema,
  adminUserUpdateSchema,
  createReportSchema,
  REPORT_STATUSES,
  type AdminPage,
  type AdminReport,
  type AdminStats,
  type AdminTrack,
  type AdminTrackUpdate,
  type AdminUser,
  type AdminUserUpdate,
  type CreateReportInput,
  type ReportStatusType,
} from '@sonara/shared';
import { z } from 'zod';
import { CurrentUser, Roles } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { AdminService } from './admin.service.js';

type ListQuery = z.infer<typeof adminListQuerySchema>;

/** Anyone signed in can report content; admins review it. */
@Controller('reports')
export class ReportsController {
  constructor(private readonly admin: AdminService) {}

  @Post()
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 hour' } })
  async create(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(createReportSchema)) body: CreateReportInput,
  ): Promise<{ received: true }> {
    await this.admin.createReport(user.userId, body);
    return { received: true };
  }
}

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('stats')
  @Header('Cache-Control', 'no-store')
  stats(): Promise<AdminStats> {
    return this.admin.stats();
  }

  @Get('users')
  @Header('Cache-Control', 'no-store')
  users(@Query(new ZodPipe(adminListQuerySchema)) q: ListQuery): Promise<AdminPage<AdminUser>> {
    return this.admin.users(q.q || undefined, q.page);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUser() user: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(adminUserUpdateSchema)) body: AdminUserUpdate,
  ): Promise<AdminUser> {
    return this.admin.updateUser(user.userId, id, body);
  }

  @Get('tracks')
  @Header('Cache-Control', 'no-store')
  tracks(@Query(new ZodPipe(adminListQuerySchema)) q: ListQuery): Promise<AdminPage<AdminTrack>> {
    return this.admin.tracks(q.q || undefined, q.page);
  }

  @Patch('tracks/:id')
  @HttpCode(204)
  updateTrack(
    @Param('id') id: string,
    @Body(new ZodPipe(adminTrackUpdateSchema)) body: AdminTrackUpdate,
  ): Promise<void> {
    return this.admin.setTrackHidden(id, body.hidden);
  }

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  reports(
    @Query(new ZodPipe(adminListQuerySchema.extend({ status: z.enum(REPORT_STATUSES).optional() })))
    q: ListQuery & { status?: ReportStatusType },
  ): Promise<AdminPage<AdminReport>> {
    return this.admin.reports(q.status, q.page);
  }

  @Patch('reports/:id')
  @HttpCode(204)
  updateReport(
    @CurrentUser() user: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(adminReportUpdateSchema)) body: { status: ReportStatusType },
  ): Promise<void> {
    return this.admin.updateReport(user.userId, id, body.status);
  }
}
