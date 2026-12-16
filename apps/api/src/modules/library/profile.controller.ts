import { Body, Controller, Get, Header, Param, Patch } from '@nestjs/common';
import {
  preferencesSchema,
  updateProfileSchema,
  type AuthUser,
  type Preferences,
  type PublicProfile,
  type UpdateProfileInput,
} from '@sonara/shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { AuthService } from '../auth/auth.service.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { ProfileService } from './profile.service.js';

const username = new ZodPipe(z.string().regex(/^[a-z0-9_.-]{1,40}$/i));

@Controller()
export class ProfileController {
  constructor(
    private readonly profiles: ProfileService,
    private readonly auth: AuthService,
  ) {}

  @Get('users/:username')
  @Header('Cache-Control', 'private, no-cache')
  profile(
    @Param('username', username) name: string,
    @CurrentUser() user: AuthPrincipal,
  ): Promise<PublicProfile> {
    return this.profiles.publicProfile(name, user.userId);
  }

  /** Returns the updated session user so the client can refresh its cache in one round trip. */
  @Patch('me/profile')
  async updateProfile(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<AuthUser> {
    await this.profiles.updateProfile(user.userId, body);
    return this.auth.me(user);
  }

  @Get('me/preferences')
  @Header('Cache-Control', 'private, no-cache')
  preferences(@CurrentUser() user: AuthPrincipal): Promise<Required<Preferences>> {
    return this.profiles.preferences(user.userId);
  }

  @Patch('me/preferences')
  updatePreferences(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(preferencesSchema)) body: Preferences,
  ): Promise<Required<Preferences>> {
    return this.profiles.updatePreferences(user.userId, body);
  }
}
