import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="flex flex-col items-start gap-4 px-6 pb-6 pt-20">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="text-muted">We couldn’t find what you were looking for.</p>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center rounded-full bg-foreground px-6 font-semibold text-background"
      >
        Go home
      </Link>
    </div>
  );
}
