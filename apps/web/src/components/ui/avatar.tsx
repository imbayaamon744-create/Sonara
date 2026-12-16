import { cva, type VariantProps } from 'class-variance-authority';
import { Avatar as AvatarPrimitive } from 'radix-ui';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/initials';

const avatarVariants = cva(
  'relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-elevated',
  {
    variants: {
      size: {
        xs: 'size-6 text-[0.625rem]',
        sm: 'size-8 text-xs',
        md: 'size-10 text-sm',
        lg: 'size-16 text-xl',
        xl: 'size-32 text-4xl sm:size-48 sm:text-6xl',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

export interface AvatarProps extends VariantProps<typeof avatarVariants> {
  name: string;
  src?: string | null;
  className?: string;
  /** Decorative avatars (next to a visible name) should be hidden from AT. */
  decorative?: boolean;
}

export function Avatar({ name, src, size, className, decorative }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      className={cn(avatarVariants({ size }), className)}
      aria-hidden={decorative || undefined}
    >
      {src && (
        <AvatarPrimitive.Image
          src={src}
          alt={decorative ? '' : name}
          className="size-full object-cover"
          loading="lazy"
          decoding="async"
        />
      )}
      <AvatarPrimitive.Fallback
        delayMs={src ? 400 : undefined}
        className="flex size-full items-center justify-center bg-accent-gradient font-display font-bold text-accent-foreground"
      >
        <span aria-hidden>{initials(name)}</span>
        {!decorative && <span className="sr-only">{name}</span>}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
