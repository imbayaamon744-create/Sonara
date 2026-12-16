import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@sonara/shared';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { AuthLayout } from './AuthLayout';
import { GoogleButton } from './GoogleButton';
import { useLogin, useSession } from './hooks';
import { errorMessage, OAUTH_ERRORS } from './messages';
import { safeNext } from './next-path';

export default function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const { status } = useSession();
  const login = useLogin();
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors } = form.formState;

  if (status === 'authenticated' && !login.isSuccess) return <Navigate to={next} replace />;

  const onSubmit = form.handleSubmit((values) =>
    login.mutateAsync(values).then(
      () => navigate(next, { replace: true }),
      () => form.setFocus('password'),
    ),
  );

  const oauthError = OAUTH_ERRORS[params.get('error') ?? ''];
  const formError = login.error ? errorMessage(login.error) : oauthError;

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to keep listening.">
      <GoogleButton next={next} />
      <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-5">
        {formError && (
          <p
            role="alert"
            className="rounded-lg bg-danger/15 px-4 py-3 text-sm font-medium text-foreground"
          >
            {formError}
          </p>
        )}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email?.message && 'Enter a valid email address.'}
          {...form.register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          revealable
          error={errors.password && 'Enter your password.'}
          {...form.register('password')}
        />
        <Button type="submit" size="lg" block loading={login.isPending}>
          {login.isPending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="mt-8 text-center text-muted">
        New to Sonara?{' '}
        <Link
          to={next === '/' ? '/signup' : `/signup?next=${encodeURIComponent(next)}`}
          className="font-semibold text-foreground underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
