import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { RadioGroup } from 'radix-ui';
import { useId } from 'react';
import { cn } from '@/lib/cn';
import { usePreferences } from '@/stores/preferences';
import { ACCENT_PRESETS, type ThemePreference } from './accents';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
];

export function ThemeSwitcher({ className }: { className?: string }) {
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  return (
    <RadioGroup.Root
      aria-label="Theme"
      value={theme}
      onValueChange={(v) => setTheme(v as ThemePreference)}
      orientation="horizontal"
      className={cn('inline-flex rounded-full bg-foreground/[0.07] p-1', className)}
    >
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
        <RadioGroup.Item
          key={value}
          value={value}
          className={cn(
            'flex min-h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold text-muted transition-colors touch:min-h-11',
            'can-hover:hover:text-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background',
            'forced-colors:data-[state=checked]:border forced-colors:data-[state=checked]:border-[Highlight]',
          )}
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export function AccentPicker({ className }: { className?: string }) {
  const accent = usePreferences((s) => s.accent);
  const setAccent = usePreferences((s) => s.setAccent);
  const customId = useId();
  const isCustom = accent.startsWith('#');

  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <RadioGroup.Root
        aria-label="Accent colour"
        value={isCustom ? '' : accent}
        onValueChange={setAccent}
        orientation="horizontal"
        className="flex flex-wrap gap-3"
      >
        {ACCENT_PRESETS.map((p) => (
          <RadioGroup.Item
            key={p.id}
            value={p.id}
            aria-label={p.name}
            title={p.name}
            className="relative flex size-11 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-transform data-[state=checked]:ring-2 data-[state=checked]:ring-foreground can-hover:hover:scale-110"
            style={{ backgroundImage: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
          >
            <RadioGroup.Indicator>
              <Check aria-hidden className="size-5 text-[#06140C]" strokeWidth={3} />
            </RadioGroup.Indicator>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <label
        htmlFor={customId}
        className={cn(
          'relative flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-foreground/[0.07] py-1 pl-1 pr-4 text-sm font-semibold',
          isCustom && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
        )}
      >
        <span
          aria-hidden
          className="flex size-9 items-center justify-center rounded-full border hairline"
          style={{
            background: isCustom
              ? accent
              : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)',
          }}
        >
          <Palette className="size-4 text-white mix-blend-difference" />
        </span>
        Custom
        <input
          id={customId}
          type="color"
          value={isCustom ? accent : '#1ED760'}
          onChange={(e) => setAccent(e.target.value.toUpperCase())}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Custom accent colour"
        />
      </label>
    </div>
  );
}
