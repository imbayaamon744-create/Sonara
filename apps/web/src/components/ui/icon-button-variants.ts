import { cva } from 'class-variance-authority';

export const iconButtonVariants = cva(
  [
    'relative inline-flex shrink-0 select-none items-center justify-center rounded-full',
    'transition-[transform,background-color,color,filter,opacity] duration-150 ease-out',
    'active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40',
    // Expand the hit area of small buttons to ≥44px without changing layout.
    'after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[""]',
    'forced-colors:border forced-colors:border-[ButtonText]',
  ],
  {
    variants: {
      variant: {
        ghost: 'text-muted can-hover:hover:text-foreground',
        subtle: 'bg-foreground/[0.07] text-foreground can-hover:hover:bg-foreground/[0.12]',
        solid: 'bg-foreground text-background can-hover:hover:scale-105',
        accent:
          'bg-accent-gradient text-accent-foreground shadow-soft can-hover:hover:scale-105 can-hover:hover:brightness-110',
        glass: 'glass text-foreground can-hover:hover:scale-105',
      },
      size: {
        xs: 'size-7 [&_svg]:size-4',
        sm: 'size-8 [&_svg]:size-[1.125rem]',
        md: 'size-10 [&_svg]:size-5',
        lg: 'size-12 [&_svg]:size-6',
        xl: 'size-14 [&_svg]:size-7',
      },
    },
    defaultVariants: { variant: 'ghost', size: 'md' },
  },
);
