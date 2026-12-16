import { z } from '../zod.js';

export const emailSchema = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/\d/, 'Include a number');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(50),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(['USER', 'ADMIN']),
  plan: z.enum(['FREE', 'PREMIUM']),
  emailVerified: z.boolean(),
  hasPassword: z.boolean(),
  /** Linked sign-in providers, e.g. ["google"]. */
  connectedAccounts: z.array(z.string()),
  profile: z.object({
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
  }),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export interface AuthProviders {
  password: true;
  google: boolean;
}

/** Machine-readable auth error codes returned in ApiError.code. */
/**
 * GET /api/auth/session — always 200. `refreshable` means there is no valid access token but a
 * refresh cookie is present, so the client should POST /api/auth/refresh and ask again.
 */
export interface SessionResponse {
  user: AuthUser | null;
  refreshable: boolean;
}

export const AUTH_ERROR_CODES = {
  unauthenticated: 'UNAUTHENTICATED',
  tokenExpired: 'TOKEN_EXPIRED',
  refreshInvalid: 'REFRESH_INVALID',
  refreshRace: 'REFRESH_RACE',
  invalidCredentials: 'INVALID_CREDENTIALS',
  emailTaken: 'EMAIL_TAKEN',
  accountDisabled: 'ACCOUNT_DISABLED',
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  csrfInvalid: 'CSRF_INVALID',
  forbidden: 'FORBIDDEN',
  rateLimited: 'RATE_LIMITED',
} as const;
