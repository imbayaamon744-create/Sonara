import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const badgeVariants = cva(
  'inline-flex shrink-0 items-center justify-center font-semibold uppercase leading-none tracking-wide forced-colors:border',
  {
    variants: {
      variant: {
        neutral: 'rounded-full bg-foreground/10 px-2 py-1 text-[0.625rem] text-foreground',
        accent: 'rounded-full bg-accent-gradient px-2 py-1 text-[0.625rem] text-accent-foreground',
        preview:
          'rounded-full border border-accent-text/60 px-1.5 py-0.5 text-[0.5625rem] text-accent-text',
        explicit: 'h-4 min-w-4 rounded-[3px] bg-muted/80 px-1 text-[0.5625rem] text-background',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export const ExplicitBadge = () => (
  <Badge variant="explicit" title="Explicit">
    <span aria-hidden>E</span>
    <span className="sr-only">Explicit</span>
  </Badge>
);

export const PreviewBadge = () => (
  <Badge variant="preview" title="30-second preview">
    Preview
  </Badge>
);
