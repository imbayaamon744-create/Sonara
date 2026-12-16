import type { TrackRowData } from '@/components/ui/track-row';

const PALETTES = [
  ['#1ED760', '#0E7490'],
  ['#F97316', '#7C3AED'],
  ['#EC4899', '#1E3A8A'],
  ['#FACC15', '#DC2626'],
  ['#22D3EE', '#4F46E5'],
  ['#A3E635', '#15803D'],
  ['#F43F5E', '#831843'],
  ['#94A3B8', '#0F172A'],
] as const;

/** Self-contained SVG cover art (no network) for demos and tests. */
export function demoArt(seed: number, label = ''): string {
  const [a, b] = PALETTES[seed % PALETTES.length]!;
  const cx = 20 + ((seed * 37) % 60);
  const cy = 20 + ((seed * 53) % 60);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="${cx}" cy="${cy}" r="28" fill="#fff" fill-opacity=".14"/><circle cx="${100 - cx}" cy="${100 - cy}" r="18" fill="#000" fill-opacity=".12"/><text x="8" y="92" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#fff" fill-opacity=".9">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const DEMO_TRACKS: TrackRowData[] = [
  {
    id: 't1',
    title: 'Midnight Signals',
    artists: [{ id: 'a1', name: 'Nova Lane' }],
    album: { id: 'al1', title: 'Afterglow City' },
    durationMs: 214_000,
    artworkUrl: demoArt(0),
  },
  {
    id: 't2',
    title: 'Paper Satellites (feat. Juno Reyes)',
    artists: [
      { id: 'a2', name: 'The Low Orbit' },
      { id: 'a3', name: 'Juno Reyes' },
    ],
    album: { id: 'al2', title: 'Weightless Hours — Deluxe Edition' },
    durationMs: 187_500,
    artworkUrl: demoArt(1),
    explicit: true,
  },
  {
    id: 't3',
    title: 'Coastline',
    artists: [{ id: 'a4', name: 'Marisol' }],
    album: { id: 'al3', title: 'Salt & Static' },
    durationMs: 30_000,
    artworkUrl: demoArt(2),
    isPreview: true,
  },
  {
    id: 't4',
    title: 'Glass Garden',
    artists: [{ id: 'a5', name: 'Kofi Mensah' }],
    album: null,
    durationMs: 3_725_000,
    artworkUrl: null,
  },
];
