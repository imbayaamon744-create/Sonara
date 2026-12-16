import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Put } from '@nestjs/common';
import { nowPlayingSchema, type FriendActivity, type NowPlayingInput } from '@sonara/shared';
import { CurrentUser } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { AuthPrincipal } from '../auth/auth.types.js';
import { SocialService, type FollowListItem } from './social.service.js';

@Controller()
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Put('me/following/:userId')
  @HttpCode(204)
  follow(@CurrentUser() user: AuthPrincipal, @Param('userId') target: string): Promise<void> {
    return this.social.follow(user.userId, target);
  }

  @Delete('me/following/:userId')
  @HttpCode(204)
  unfollow(@CurrentUser() user: AuthPrincipal, @Param('userId') target: string): Promise<void> {
    return this.social.unfollow(user.userId, target);
  }

  @Get('users/:username/followers')
  @Header('Cache-Control', 'no-store')
  followers(
    @CurrentUser() user: AuthPrincipal,
    @Param('username') username: string,
  ): Promise<FollowListItem[]> {
    return this.social.list(username, 'followers', user.userId);
  }

  @Get('users/:username/following')
  @Header('Cache-Control', 'no-store')
  following(
    @CurrentUser() user: AuthPrincipal,
    @Param('username') username: string,
  ): Promise<FollowListItem[]> {
    return this.social.list(username, 'following', user.userId);
  }

  @Get('me/friends/activity')
  @Header('Cache-Control', 'no-store')
  activity(@CurrentUser() user: AuthPrincipal): Promise<FriendActivity[]> {
    return this.social.activity(user.userId);
  }

  @Post('me/player/now-playing')
  @HttpCode(204)
  nowPlaying(
    @CurrentUser() user: AuthPrincipal,
    @Body(new ZodPipe(nowPlayingSchema)) body: NowPlayingInput,
  ): Promise<void> {
    return this.social.nowPlaying(user.userId, body);
  }
}
