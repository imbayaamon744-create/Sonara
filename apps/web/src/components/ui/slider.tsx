import { Slider as SliderPrimitive } from 'radix-ui';
import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

export interface SliderProps {
  value: number;
  max: number;
  min?: number;
  step?: number;
  /** Accessible name, e.g. "Seek" or "Volume". */
  label: string;
  /** Human-readable value for screen readers, e.g. "1:23 of 3:45". */
  getValueText?: (value: number) => string;
  /** Fires continuously while dragging. */
  onValueChange?: (value: number) => void;
  /** Fires once when the user releases (use for seeking). */
  onValueCommit?: (value: number) => void;
  /** Optional buffered amount (e.g. media buffered end), same scale as value. */
  buffered?: number;
  disabled?: boolean;
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export const Slider = forwardRef<HTMLSpanElement, SliderProps>(
  (
    {
      value,
      max,
      min = 0,
      step = 1,
      label,
      getValueText,
      onValueChange,
      onValueCommit,
      buffered,
      disabled,
      orientation = 'horizontal',
      className,
    },
    ref,
  ) => {
    const safeMax = max > min ? max : min + 1;
    const clamped = Math.min(Math.max(value, min), safeMax);
    const bufferedPct =
      buffered != null ? ((Math.min(buffered, safeMax) - min) / (safeMax - min)) * 100 : null;
    return (
      <SliderPrimitive.Root
        ref={ref}
        value={[clamped]}
        min={min}
        max={safeMax}
        step={step}
        disabled={disabled}
        orientation={orientation}
        onValueChange={(v) => onValueChange?.(v[0] ?? 0)}
        onValueCommit={(v) => onValueCommit?.(v[0] ?? 0)}
        className={cn(
          'group relative flex touch-none select-none items-center data-[disabled]:opacity-50',
          orientation === 'horizontal' ? 'h-5 w-full touch:h-8' : 'h-full w-5 flex-col',
          className,
        )}
      >
        <SliderPrimitive.Track
          className={cn(
            'relative grow overflow-hidden rounded-full bg-foreground/20 transition-[height]',
            orientation === 'horizontal'
              ? 'h-1 group-hover:h-1.5 touch:h-1.5'
              : 'w-1 group-hover:w-1.5',
            'forced-colors:bg-[GrayText]',
          )}
        >
          {bufferedPct != null && (
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 bg-foreground/25"
              style={{ width: `${bufferedPct}%` }}
            />
          )}
          <SliderPrimitive.Range
            className={cn(
              'absolute rounded-full bg-foreground group-hover:bg-accent-text group-focus-within:bg-accent-text',
              orientation === 'horizontal' ? 'h-full' : 'w-full',
              'forced-colors:bg-[Highlight]',
            )}
          />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={label}
          aria-valuetext={getValueText?.(clamped)}
          className={cn(
            'block size-3.5 rounded-full bg-foreground shadow-soft transition-opacity',
            'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 touch:size-4 touch:opacity-100',
            'forced-colors:bg-[ButtonText] forced-colors:opacity-100',
          )}
        />
      </SliderPrimitive.Root>
    );
  },
);
Slider.displayName = 'Slider';
