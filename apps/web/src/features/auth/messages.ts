import { ApiError } from '@/lib/api';

/** Errors passed back from the Google redirect flow as ?error=… */
export const OAUTH_ERRORS: Record<string, string> = {
  google_cancelled: 'Google sign-in was cancelled.',
  google_failed: 'Google sign-in didn’t work. Please try again.',
  google_disabled: 'Google sign-in isn’t available right now.',
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Something went wrong. Please try again.';
}
