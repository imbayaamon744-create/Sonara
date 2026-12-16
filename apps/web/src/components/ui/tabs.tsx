import { Tabs as TabsPrimitive } from 'radix-ui';
import { createContext, forwardRef, useContext, type ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/cn';

type TabsVariant = 'pill' | 'underline';
const VariantCtx = createContext<TabsVariant>('pill');

export const Tabs = TabsPrimitive.Root;

export const TabsList = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<typeof TabsPrimitive.List> & { variant?: TabsVariant }
>(({ className, variant = 'pill', ...props }, ref) => (
  <VariantCtx.Provider value={variant}>
    <TabsPrimitive.List
      ref={ref}
      className={cn(
        'flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        variant === 'pill' ? 'gap-2 py-1' : 'gap-6 border-b hairline',
        className,
      )}
      {...props}
    />
  </VariantCtx.Provider>
));
TabsList.displayName = 'TabsList';

export const TabsTrigger = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => {
  const variant = useContext(VariantCtx);
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        'shrink-0 whitespace-nowrap text-sm font-semibold transition-colors disabled:opacity-50',
        variant === 'pill' &&
          'min-h-9 rounded-full bg-foreground/[0.07] px-4 text-foreground touch:min-h-11 can-hover:hover:bg-foreground/[0.12] data-[state=active]:bg-foreground data-[state=active]:text-background forced-colors:border forced-colors:data-[state=active]:border-[Highlight]',
        variant === 'underline' &&
          '-mb-px min-h-11 border-b-2 border-transparent text-muted can-hover:hover:text-foreground data-[state=active]:border-accent-text data-[state=active]:text-foreground',
        className,
      )}
      {...props}
    />
  );
});
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn('mt-4 animate-fade-up focus-visible:outline-offset-4', className)}
    {...props}
  />
));
TabsContent.displayName = 'TabsContent';
