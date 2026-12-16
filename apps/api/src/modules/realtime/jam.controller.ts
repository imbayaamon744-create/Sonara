import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { createJamSchema, jamCodeSchema, type CreateJamInput, type JamState } from '@sonara/shared';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { JamService } from './jam.service.js';

@Controller('jams')
export class JamController {
  constructor(private readonly jams: JamService) {}

  /** Starts a Jam from the host's current queue. Members then join over Socket.IO. */
  @Post()
  create(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(createJamSchema)) body: CreateJamInput,
  ): Promise<JamState> {
    return this.jams.create(user.userId, body);
  }

  @Get('mine')
  @Header('Cache-Control', 'no-store')
  async mine(@CurrentUser() user: AuthPrincipal): Promise<{ jam: JamState | null }> {
    return { jam: await this.jams.mine(user.userId) };
  }

  /** Preview before joining (who's hosting, what's playing). */
  @Get(':code')
  @Header('Cache-Control', 'no-store')
  get(@Param('code', new ZodPipe(jamCodeSchema)) code: string): Promise<JamState> {
    return this.jams.get(code);
  }

  @Delete(':code')
  @HttpCode(204)
  end(
    @CurrentUser() user: AuthPrincipal,
    @Param('code', new ZodPipe(jamCodeSchema)) code: string,
  ): Promise<void> {
    return this.jams.end(code, user.userId);
  }
}
