import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  /** Validation message — rendered and wired via aria-describedby / aria-invalid. */
  error?: string;
  hint?: string;
  /** Adds a show/hide toggle for password inputs. */
  revealable?: boolean;
}

/** Labelled input with accessible error/hint text. Large (44px) touch target. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  ({ label, error, hint, revealable, type = 'text', className, ...props }, ref) => {
    const id = useId();
    const [revealed, setRevealed] = useState(false);
    const describedBy =
      [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
    const inputType = revealable && revealed ? 'text' : type;

    return (
      <div className={cn('flex flex-col gap-1.5', className)}>
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={id}
            type={inputType}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              'h-12 w-full rounded-lg border bg-elevated px-4 text-base text-foreground placeholder:text-muted/70',
              'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              error ? 'border-danger' : 'border-foreground/15 can-hover:hover:border-foreground/40',
              revealable && 'pr-12',
            )}
            {...props}
          />
          {revealable && (
            <button
              type="button"
              onClick={() => setRevealed((v) => !v)}
              aria-label={revealed ? 'Hide password' : 'Show password'}
              aria-pressed={revealed}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-muted can-hover:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
            >
              {revealed ? (
                <EyeOff className="size-5" aria-hidden />
              ) : (
                <Eye className="size-5" aria-hidden />
              )}
            </button>
          )}
        </div>
        {hint && !error && (
          <p id={`${id}-hint`} className="text-sm text-muted">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${id}-error`} className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
      </div>
    );
  },
);
TextField.displayName = 'TextField';
