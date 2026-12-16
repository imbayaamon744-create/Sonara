/** Compact "time ago" for activity feeds: "now", "5 min", "3 hr", "2 d", "4 wk". */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86_400) return `${Math.floor(s / 3600)} hr`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} d`;
  return `${Math.floor(s / (7 * 86_400))} wk`;
}
