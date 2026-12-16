import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AUTH_ERROR_CODES,
  slugify,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
} from '@sonara/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RedisService } from '../../infra/redis/redis.module.js';
import type { AuthPrincipal, RequestMeta } from './auth.types.js';
import type { GoogleProfile } from './google.service.js';
import { PasswordService } from './password.service.js';
import { SessionService, type IssuedSession } from './session.service.js';
import { TokenService } from './token.service.js';

const MAX_FAILED_LOGINS = 10;
const FAILED_LOGIN_WINDOW_S = 15 * 60;

const userInclude = {
  profile: true,
  plan: true,
  oauthAccounts: { select: { provider: true } },
} satisfies Prisma.UserInclude;
type UserWithProfile = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export interface AuthResult {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
  ) {}

  // ── Registration & login ──────────────────────────────────────────────────

  async register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException({
        message: 'An account with this email already exists',
        code: AUTH_ERROR_CODES.emailTaken,
      });

    const passwordHash = await this.passwords.hash(input.password);
    const planId = await this.freePlanId();
    let user: UserWithProfile;
    try {
      user = await this.createUserWithProfile({
        email: input.email,
        passwordHash,
        planId,
        displayName: input.displayName,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({
          message: 'An account with this email already exists',
          code: AUTH_ERROR_CODES.emailTaken,
        });
      }
      throw e;
    }
    return this.issue(user, meta);
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<AuthResult> {
    const failKey = `sonara:auth:fail:${input.email}`;
    const failures = Number((await this.redisGet(failKey)) ?? 0);
    if (failures >= MAX_FAILED_LOGINS) {
      throw new HttpException(
        {
          message: 'Too many failed attempts — try again in a few minutes',
          code: AUTH_ERROR_CODES.tooManyAttempts,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: userInclude,
    });
    const ok = user?.passwordHash
      ? await this.passwords.verify(user.passwordHash, input.password)
      : (await this.passwords.burnTime(input.password), false);

    if (!user || !ok) {
      await this.recordFailure(failKey);
      throw new UnauthorizedException({
        message: 'Incorrect email or password',
        code: AUTH_ERROR_CODES.invalidCredentials,
      });
    }
    if (user.disabledAt)
      throw new ForbiddenException({
        message: 'This account has been disabled',
        code: AUTH_ERROR_CODES.accountDisabled,
      });

    await this.redis.client?.del(failKey).catch(() => undefined);
    if (user.passwordHash && this.passwords.needsRehash(user.passwordHash)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(input.password) },
      });
    }
    return this.issue(user, meta);
  }

  // ── Google ────────────────────────────────────────────────────────────────

  /**
   * Signs in with Google. Existing Google links win; otherwise a *verified* Google email is
   * linked to the matching account, or a new account is created.
   */
  async loginWithGoogle(g: GoogleProfile, meta: RequestMeta): Promise<AuthResult> {
    const linked = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider: 'google', providerAccountId: g.sub } },
      include: { user: { include: userInclude } },
    });
    let user = linked?.user ?? null;

    if (!user) {
      if (!g.emailVerified) {
        throw new ForbiddenException({
          message: 'Your Google email address is not verified',
          code: AUTH_ERROR_CODES.forbidden,
        });
      }
      user = await this.prisma.user.findUnique({ where: { email: g.email }, include: userInclude });
      if (!user) {
        user = await this.createUserWithProfile({
          email: g.email,
          passwordHash: null,
          planId: await this.freePlanId(),
          displayName: g.name ?? g.email.split('@')[0] ?? 'Listener',
          avatarUrl: g.picture,
          emailVerified: true,
        });
      } else if (!user.emailVerifiedAt) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: new Date() },
        });
      }
      await this.prisma.oAuthAccount.create({
        data: { userId: user.id, provider: 'google', providerAccountId: g.sub },
      });
    }
    if (user.disabledAt)
      throw new ForbiddenException({
        message: 'This account has been disabled',
        code: AUTH_ERROR_CODES.accountDisabled,
      });
    return this.issue(user, meta);
  }

  // ── Sessions ──────────────────────────────────────────────────────────────

  async refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<AuthResult> {
    if (!refreshToken) {
      throw new UnauthorizedException({
        message: 'Not signed in',
        code: AUTH_ERROR_CODES.refreshInvalid,
      });
    }
    const session = await this.sessions.rotate(refreshToken, meta);
    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      include: userInclude,
    });
    if (!user || user.disabledAt) {
      await this.sessions.revokeFamily(session.familyId);
      throw new UnauthorizedException({
        message: 'Session expired — please sign in again',
        code: AUTH_ERROR_CODES.refreshInvalid,
      });
    }
    return this.withAccess(user, session);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.sessions.revokeByToken(refreshToken);
  }

  async logoutAll(userId: string): Promise<void> {
    await this.sessions.revokeAllForUser(userId);
  }

  async me(principal: AuthPrincipal): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: principal.userId },
      include: userInclude,
    });
    if (!user || user.disabledAt)
      throw new UnauthorizedException({
        message: 'Not signed in',
        code: AUTH_ERROR_CODES.unauthenticated,
      });
    return this.toAuthUser(user);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async issue(user: UserWithProfile, meta: RequestMeta): Promise<AuthResult> {
    return this.withAccess(user, await this.sessions.create(user.id, meta));
  }

  private async withAccess(user: UserWithProfile, session: IssuedSession): Promise<AuthResult> {
    const accessToken = await this.tokens.signAccess({
      userId: user.id,
      role: user.role,
      plan: user.plan?.tier ?? 'FREE',
      sessionFamily: session.familyId,
    });
    return { user: this.toAuthUser(user), accessToken, refreshToken: session.refreshToken };
  }

  toAuthUser(user: UserWithProfile): AuthUser {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      plan: user.plan?.tier ?? 'FREE',
      emailVerified: !!user.emailVerifiedAt,
      hasPassword: !!user.passwordHash,
      connectedAccounts: [...new Set(user.oauthAccounts.map((a) => a.provider))],
      profile: {
        username: user.profile?.username ?? user.id,
        displayName: user.profile?.displayName ?? user.email,
        avatarUrl: user.profile?.avatarUrl ?? null,
      },
    };
  }

  private async freePlanId(): Promise<string> {
    const plan = await this.prisma.plan.upsert({
      where: { tier: 'FREE' },
      update: {},
      create: { tier: 'FREE', name: 'Sonara Free' },
      select: { id: true },
    });
    return plan.id;
  }

  /** Creates user + profile, retrying with a numeric suffix if the username is taken. */
  private async createUserWithProfile(args: {
    email: string;
    passwordHash: string | null;
    planId: string;
    displayName: string;
    avatarUrl?: string | null;
    emailVerified?: boolean;
  }): Promise<UserWithProfile> {
    const base = (
      slugify(args.displayName).replace(/-/g, '') ||
      slugify(args.email.split('@')[0] ?? '').replace(/-/g, '') ||
      'listener'
    ).slice(0, 20);
    for (let attempt = 0; attempt < 6; attempt++) {
      const username = attempt === 0 ? base : `${base}${Math.floor(1000 + Math.random() * 9000)}`;
      try {
        return await this.prisma.user.create({
          data: {
            email: args.email,
            passwordHash: args.passwordHash,
            planId: args.planId,
            emailVerifiedAt: args.emailVerified ? new Date() : null,
            profile: {
              create: {
                username,
                displayName: args.displayName.trim().slice(0, 50),
                avatarUrl: args.avatarUrl ?? null,
              },
            },
          },
          include: userInclude,
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
        // Unique violation: if the email now exists the race was on the email; otherwise it
        // was the username, so retry with a suffix. (Error metadata shape varies by adapter.)
        const emailTaken = await this.prisma.user.count({ where: { email: args.email } });
        if (emailTaken) throw e;
      }
    }
    throw new ConflictException('Could not allocate a username — please try again');
  }

  private async redisGet(key: string): Promise<string | null> {
    try {
      return (await this.redis.client?.get(key)) ?? null;
    } catch {
      return null; // Redis outage must not lock everyone out.
    }
  }

  private async recordFailure(key: string): Promise<void> {
    try {
      const n = await this.redis.client?.incr(key);
      if (n === 1) await this.redis.client?.expire(key, FAILED_LOGIN_WINDOW_S);
    } catch {
      /* best effort */
    }
  }
}
