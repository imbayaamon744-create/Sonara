import { Body, Controller, Get, Header, HttpCode, Post, Put, Query } from '@nestjs/common';
import {
  listenSchema,
  queueStateSchema,
  type ListenInput,
  type QueueStateInput,
  type QueueStateResponse,
  type RecentlyPlayedItem,
} from '@sonara/shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { PlayerService } from './player.service.js';

@Controller('me/player')
export class PlayerController {
  constructor(private readonly player: PlayerService) {}

  @Get('queue')
  @Header('Cache-Control', 'no-store')
  queue(@CurrentUser() user: AuthPrincipal): Promise<QueueStateResponse> {
    return this.player.getQueue(user.userId);
  }

  @Put('queue')
  @HttpCode(204)
  async saveQueue(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(queueStateSchema)) body: QueueStateInput,
  ): Promise<void> {
    await this.player.saveQueue(user.userId, body);
  }

  @Post('history')
  @HttpCode(202)
  async listen(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(listenSchema)) body: ListenInput,
  ): Promise<{ recorded: boolean }> {
    return { recorded: await this.player.recordListen(user.userId, body) };
  }

  @Get('recent')
  @Header('Cache-Control', 'no-store')
  recent(
    @CurrentUser() user: AuthPrincipal,
    @Query('limit', new ZodPipe(z.coerce.number().int().min(1).max(50).default(20))) limit: number,
  ): Promise<RecentlyPlayedItem[]> {
    return this.player.recent(user.userId, limit);
  }
}
