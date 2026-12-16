import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { slugify } from '@sonara/shared';

export function DemoSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = slugify(title);
  return (
    <section aria-labelledby={id} className="scroll-mt-20">
      <h2 id={id} className="text-2xl font-bold">
        {title}
      </h2>
      {description && <p className="mt-1 max-w-prose text-sm text-muted">{description}</p>}
      <div className={cn('mt-4 rounded-2xl border p-4 hairline sm:p-6', className)}>{children}</div>
    </section>
  );
}

export function DemoRow({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-2">
      {label && (
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>
      )}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
