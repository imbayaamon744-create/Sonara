import { QueryClientProvider } from '@tanstack/react-query';
import { LazyMotion, MotionConfig } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useSessionLostListener } from '@/features/auth/hooks';
import { ThemeController } from '@/features/theme/ThemeController';
import { createQueryClient } from '@/lib/query-client';

const loadMotionFeatures = () => import('@/lib/motion-features').then((mod) => mod.default);

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeController />
      <SessionLostListener />
      {/* `strict` forbids the heavy `motion.*` components — use the lightweight `m.*`. */}
      <LazyMotion features={loadMotionFeatures} strict>
        {/* "user" honours prefers-reduced-motion for every Framer Motion animation. */}
        <MotionConfig reducedMotion="user">
          <TooltipProvider>
            {children}
            <Toaster />
          </TooltipProvider>
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  );
}

function SessionLostListener() {
  useSessionLostListener();
  return null;
}
