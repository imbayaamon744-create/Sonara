import type { VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { iconButtonVariants } from './icon-button-variants';
import { Tooltip } from './tooltip';

export interface IconButtonProps
  extends
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'>,
    VariantProps<typeof iconButtonVariants> {
  /** Required accessible name (also used as the tooltip). */
  label: string;
  icon: ReactNode;
  /** Toggle state (e.g. shuffle on). Renders aria-pressed and an accent indicator dot. */
  active?: boolean;
  /** Show the small dot under active toggles (default true). */
  indicator?: boolean;
  /** Tooltip content; `true` (default) uses the label, `false` disables it. */
  tooltip?: ReactNode;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      label,
      icon,
      active,
      indicator = true,
      tooltip = true,
      tooltipSide,
      className,
      variant,
      size,
      ...props
    },
    ref,
  ) => {
    const button = (
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn(
          iconButtonVariants({ variant, size }),
          active && variant !== 'accent' && variant !== 'solid' && 'text-accent-text',
          className,
        )}
        {...props}
      >
        <span aria-hidden className="contents">
          {icon}
        </span>
        {active && indicator && (
          <span
            aria-hidden
            className="absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent-text"
          />
        )}
      </button>
    );
    if (!tooltip) return button;
    return (
      <Tooltip content={tooltip === true ? label : tooltip} side={tooltipSide}>
        {button}
      </Tooltip>
    );
  },
);
IconButton.displayName = 'IconButton';
