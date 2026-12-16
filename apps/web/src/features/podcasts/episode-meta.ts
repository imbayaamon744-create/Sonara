import type { EpisodeSummary } from '@sonara/shared';

const dateFmt = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

export function episodeMeta(
  ep: Pick<EpisodeSummary, 'publishedAt' | 'durationMs' | 'progress'>,
): string {
  const parts: string[] = [];
  if (ep.publishedAt) parts.push(dateFmt.format(new Date(ep.publishedAt)));
  if (ep.durationMs) {
    const left =
      ep.progress && !ep.progress.completed ? ep.durationMs - ep.progress.positionMs : null;
    parts.push(left && left > 0 ? `${formatMinutes(left)} left` : formatMinutes(ep.durationMs));
  }
  return parts.join(' • ');
}

function formatMinutes(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} hr ${min % 60} min`;
}
