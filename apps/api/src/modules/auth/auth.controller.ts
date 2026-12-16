import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import {
  loginSchema,
  registerSchema,
  type AuthProviders,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
  type SessionResponse,
} from '@sonara/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CurrentUser, Public } from '../../common/decorators.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ENV, SECRETS } from '../../config/config.module.js';
import type { Env, Secrets } from '../../config/env.js';
import { AuthService, type AuthResult } from './auth.service.js';
import {
  OAUTH_COOKIE,
  REFRESH_COOKIE,
  type AuthPrincipal,
  type RequestMeta,
} from './auth.types.js';
import { clearAuthCookies, cookieSecure, setAuthCookies, setCsrfCookie } from './cookies.js';
import { issueCsrfToken } from './csrf.js';
import { GoogleOAuthService, safeNextPath, type OAuthState } from './google.service.js';

const meta = (req: FastifyRequest): RequestMeta => ({
  userAgent: req.headers['user-agent'],
  ip: req.ip,
});
function parseOAuthState(raw: string | null | undefined): OAuthState | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as OAuthState;
  } catch {
    return null;
  }
}

const perMinute = (max: number) => ({ rateLimit: { max, timeWindow: '1 minute' } });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleOAuthService,
    @Inject(ENV) private readonly env: Env,
    @Inject(SECRETS) private readonly secrets: Secrets,
  ) {}

  /** Issues a CSRF token (cookie + body). The SPA sends it back as X-CSRF-Token. */
  @Public()
  @Get('csrf')
  csrf(@Res({ passthrough: true }) reply: FastifyReply): { csrfToken: string } {
    const csrfToken = issueCsrfToken(this.secrets.csrf);
    setCsrfCookie(reply, this.env, csrfToken);
    void reply.header('Cache-Control', 'no-store');
    return { csrfToken };
  }

  @Public()
  @Get('providers')
  providers(): AuthProviders {
    return { password: true, google: this.google.enabled };
  }

  @Public()
  @Post('register')
  @RouteConfig(perMinute(5))
  async register(
    @Body(new ZodPipe(registerSchema)) body: RegisterInput,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthUser> {
    return this.respond(reply, await this.auth.register(body, meta(req)));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @RouteConfig(perMinute(10))
  async login(
    @Body(new ZodPipe(loginSchema)) body: LoginInput,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthUser> {
    return this.respond(reply, await this.auth.login(body, meta(req)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @RouteConfig(perMinute(30))
  async refresh(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthUser> {
    return this.respond(reply, await this.auth.refresh(req.cookies[REFRESH_COOKIE], meta(req)));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logout(req.cookies[REFRESH_COOKIE]);
    clearAuthCookies(reply, this.env);
  }

  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(
    @CurrentUser() user: AuthPrincipal,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logoutAll(user.userId);
    clearAuthCookies(reply, this.env);
  }

  /**
   * Session probe for the SPA: always 200 so signed-out visitors don't produce 401 noise.
   * The refresh cookie is scoped to /api/auth, so its presence is visible here.
   */
  @Public()
  @Get('session')
  async session(
    @CurrentUser() user: AuthPrincipal | undefined,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<SessionResponse> {
    void reply.header('Cache-Control', 'no-store');
    if (user) {
      try {
        return { user: await this.auth.me(user), refreshable: false };
      } catch {
        /* user deleted or disabled — fall through */
      }
    }
    return { user: null, refreshable: !!req.cookies[REFRESH_COOKIE] };
  }

  @Get('me')
  me(@CurrentUser() user: AuthPrincipal): Promise<AuthUser> {
    return this.auth.me(user);
  }

  // ── Google (top-level browser redirects) ──────────────────────────────────

  @Public()
  @Get('google')
  @RouteConfig(perMinute(20))
  googleStart(@Query('next') next: string | undefined, @Res() reply: FastifyReply): void {
    if (!this.google.enabled)
      return void reply.redirect(this.webUrl('/login?error=google_disabled'), 302);
    const { url, state } = this.google.start(next);
    void reply.setCookie(OAUTH_COOKIE, JSON.stringify(state), {
      httpOnly: true,
      secure: cookieSecure(this.env),
      sameSite: 'lax',
      path: '/api/auth/google',
      maxAge: 600,
      signed: true,
    });
    void reply.redirect(url, 302);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const raw = req.cookies[OAUTH_COOKIE];
    void reply.clearCookie(OAUTH_COOKIE, { path: '/api/auth/google' });
    const unsigned = raw ? req.unsignCookie(raw) : null;
    const saved = parseOAuthState(unsigned?.valid ? unsigned.value : null);
    if (error || !code || !state || !saved) {
      return void reply.redirect(
        this.webUrl(
          `/login?error=${error === 'access_denied' ? 'google_cancelled' : 'google_failed'}`,
        ),
        302,
      );
    }
    try {
      const profile = await this.google.finish(code, state, saved);
      const result = await this.auth.loginWithGoogle(profile, meta(req));
      setAuthCookies(reply, this.env, result.accessToken, result.refreshToken);
      void reply.redirect(this.webUrl(safeNextPath(saved.next)), 302);
    } catch {
      void reply.redirect(this.webUrl('/login?error=google_failed'), 302);
    }
  }

  private respond(reply: FastifyReply, result: AuthResult): AuthUser {
    setAuthCookies(reply, this.env, result.accessToken, result.refreshToken);
    void reply.header('Cache-Control', 'no-store');
    return result.user;
  }

  private webUrl(path: string): string {
    return `${(this.env.WEB_APP_URL ?? '').replace(/\/+$/, '')}${path}`;
  }
}
