import { ChevronLeft, ChevronRight, Monitor, Moon, Sun, SunMoon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ActionMenuButton } from '@/components/ui/menu';
import { UserMenu } from '@/features/auth/UserMenu';
import { IconButton } from '@/components/ui/icon-button';
import { cn } from '@/lib/cn';
import { usePreferences } from '@/stores/preferences';

export function TopBar({ scrolled = false }: { scrolled?: boolean }) {
  const navigate = useNavigate();
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;

  return (
    <header
      className={cn(
        'sticky top-0 z-20 flex h-16 items-center gap-2 px-4 transition-colors duration-200 sm:px-6',
        scrolled && 'glass border-x-0 border-t-0',
      )}
    >
      <div className="hidden gap-2 md:flex">
        <IconButton
          label="Go back"
          icon={<ChevronLeft />}
          variant="glass"
          size="sm"
          disabled={idx === 0}
          onClick={() => navigate(-1)}
        />
        <IconButton
          label="Go forward"
          icon={<ChevronRight />}
          variant="glass"
          size="sm"
          onClick={() => navigate(1)}
        />
      </div>
      <div className="flex-1" />
      <ActionMenuButton
        label="Appearance"
        icon={<SunMoon />}
        variant="glass"
        items={[
          { kind: 'label', id: 'l', label: 'Theme' },
          {
            id: 'system',
            label: 'System',
            icon: Monitor,
            checked: theme === 'system',
            onSelect: () => setTheme('system'),
          },
          {
            id: 'dark',
            label: 'Dark',
            icon: Moon,
            checked: theme === 'dark',
            onSelect: () => setTheme('dark'),
          },
          {
            id: 'light',
            label: 'Light',
            icon: Sun,
            checked: theme === 'light',
            onSelect: () => setTheme('light'),
          },
        ]}
      />
      <UserMenu />
    </header>
  );
}
