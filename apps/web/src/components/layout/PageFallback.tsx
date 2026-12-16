export function PageFallback() {
  return (
    <div role="status" aria-live="polite" className="px-6 pb-6 pt-20">
      <span className="sr-only">Loading…</span>
      <div className="mb-6 h-9 w-48 animate-pulse rounded-lg bg-elevated" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aspect-square animate-pulse rounded-xl bg-elevated" />
        ))}
      </div>
    </div>
  );
}
