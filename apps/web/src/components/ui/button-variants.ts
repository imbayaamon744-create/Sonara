import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  [
    'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold',
    'transition-[transform,background-color,color,border-color,filter] duration-150 ease-out',
    'active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
    '[&_svg]:size-[1.15em] [&_svg]:shrink-0',
    'forced-colors:border forced-colors:border-[ButtonText]',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-accent-gradient text-accent-foreground shadow-soft can-hover:hover:brightness-110',
        secondary: 'bg-foreground text-background can-hover:hover:scale-[1.03]',
        outline:
          'border border-foreground/30 text-foreground can-hover:hover:scale-[1.03] can-hover:hover:border-foreground',
        ghost: 'text-muted can-hover:hover:bg-foreground/[0.06] can-hover:hover:text-foreground',
        danger: 'bg-danger text-white can-hover:hover:brightness-110',
      },
      size: {
        sm: 'h-9 px-4 text-sm touch:h-11',
        md: 'h-11 px-6 text-sm',
        lg: 'h-12 px-8 text-base',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);
