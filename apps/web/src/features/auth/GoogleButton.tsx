import { buttonVariants } from '@/components/ui/button-variants';
import { env } from '@/lib/env';
import { GoogleIcon } from './AuthLayout';
import { useAuthProviders } from './hooks';

/** Rendered only when the API reports Google sign-in as configured. Full-page redirect. */
export function GoogleButton({ next }: { next: string }) {
  const { data } = useAuthProviders();
  if (!data?.google) return null;
  return (
    <>
      <a
        href={`${env.apiUrl}/api/auth/google?next=${encodeURIComponent(next)}`}
        className={buttonVariants({ variant: 'outline', block: true })}
      >
        <GoogleIcon />
        Continue with Google
      </a>
      <div
        className="my-6 flex items-center gap-4 text-sm text-muted"
        role="separator"
        aria-label="or"
      >
        <span className="h-px flex-1 bg-foreground/15" />
        or
        <span className="h-px flex-1 bg-foreground/15" />
      </div>
    </>
  );
}
