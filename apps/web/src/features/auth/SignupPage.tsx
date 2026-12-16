import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterInput } from '@sonara/shared';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { ApiError } from '@/lib/api';
import { AuthLayout } from './AuthLayout';
import { GoogleButton } from './GoogleButton';
import { useRegister, useSession } from './hooks';
import { errorMessage } from './messages';
import { safeNext } from './next-path';

const PASSWORD_HINT = 'At least 10 characters, with upper- and lower-case letters and a number.';

export default function SignupPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const { status } = useSession();
  const signup = useRegister();
  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '', displayName: '' },
  });
  const { errors } = form.formState;

  if (status === 'authenticated' && !signup.isSuccess) return <Navigate to={next} replace />;

  const onSubmit = form.handleSubmit((values) =>
    signup.mutateAsync(values).then(
      () => navigate(next, { replace: true }),
      (e: unknown) => {
        if (e instanceof ApiError && e.code === 'EMAIL_TAKEN') {
          form.setError(
            'email',
            { type: 'server', message: 'An account with this email already exists.' },
            { shouldFocus: true },
          );
        }
      },
    ),
  );

  const formError =
    signup.error && !(signup.error instanceof ApiError && signup.error.code === 'EMAIL_TAKEN')
      ? errorMessage(signup.error)
      : undefined;

  return (
    <AuthLayout title="Sign up to start listening" subtitle="Free forever. No credit card needed.">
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
          error={
            errors.email &&
            (errors.email.type === 'server' ? errors.email.message : 'Enter a valid email address.')
          }
          {...form.register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          revealable
          hint={PASSWORD_HINT}
          error={errors.password && PASSWORD_HINT}
          {...form.register('password')}
        />
        <TextField
          label="What should we call you?"
          autoComplete="nickname"
          hint="This appears on your profile."
          error={errors.displayName && 'Enter a name (up to 50 characters).'}
          {...form.register('displayName')}
        />
        <Button type="submit" size="lg" block loading={signup.isPending}>
          {signup.isPending ? 'Creating account…' : 'Sign up'}
        </Button>
      </form>
      <p className="mt-8 text-center text-muted">
        Already have an account?{' '}
        <Link
          to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`}
          className="font-semibold text-foreground underline underline-offset-4"
        >
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
