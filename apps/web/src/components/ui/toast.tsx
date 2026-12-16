import { Toaster as Sonner } from 'sonner';
import { useResolvedTheme } from '@/features/theme/useResolvedTheme';

/** App-wide toast region. Sits above the mobile player + tab bar. */
export function Toaster() {
  const theme = useResolvedTheme();
  return (
    <Sonner
      theme={theme}
      position="bottom-center"
      offset={{ bottom: 'calc(var(--player-height) + 1rem)' }}
      mobileOffset={{
        bottom: 'calc(var(--mobile-tabs-height) + 4.5rem + env(safe-area-inset-bottom))',
      }}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            '!rounded-xl !border-0 !bg-elevated !text-foreground !shadow-lift !font-sans forced-colors:!border',
          description: '!text-muted',
          actionButton: '!rounded-full !bg-foreground !text-background !font-semibold',
          closeButton: '!bg-elevated !text-foreground !border-0',
        },
      }}
    />
  );
}
