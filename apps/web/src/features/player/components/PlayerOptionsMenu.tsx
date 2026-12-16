import { Gauge, Moon, SlidersHorizontal, Waves } from 'lucide-react';
import { ActionMenuButton } from '@/components/ui/menu';
import type { MenuAction } from '@/components/ui/menu';
import { EQ_PRESET_IDS, EQ_PRESETS } from '../eq-presets';
import { SPEEDS, usePlayer } from '../player-store';
import { sleepLabel } from '../sleep-timer';

const SLEEP_MINUTES = [5, 15, 30, 45, 60, 90];
const CROSSFADES = [0, 3, 6, 9, 12];

/** Speed, sleep timer, crossfade and equaliser — one menu so the bar stays uncluttered. */
export function PlayerOptionsMenu({ side = 'top' }: { side?: 'top' | 'bottom' }) {
  const rate = usePlayer((s) => s.rate);
  const sleep = usePlayer((s) => s.sleep);
  const crossfade = usePlayer((s) => s.crossfadeSec);
  const eq = usePlayer((s) => s.eqPreset);
  const eqBypassed = usePlayer((s) => s.eqBypassed);
  const { setRate, setSleep, setCrossfade, setEqPreset } = usePlayer.getState();
  const left = sleepLabel(sleep);

  const items: MenuAction[] = [
    {
      kind: 'submenu',
      id: 'speed',
      label: `Playback speed (${rate}×)`,
      icon: Gauge,
      items: SPEEDS.map((s) => ({
        id: `speed-${s}`,
        label: s === 1 ? 'Normal (1×)' : `${s}×`,
        checked: rate === s,
        onSelect: () => setRate(s),
      })),
    },
    {
      kind: 'submenu',
      id: 'sleep',
      label: left ? `Sleep timer (${left})` : 'Sleep timer',
      icon: Moon,
      items: [
        { id: 'sleep-off', label: 'Off', checked: !sleep, onSelect: () => setSleep(null) },
        ...SLEEP_MINUTES.map((m) => ({
          id: `sleep-${m}`,
          label: `${m} minutes`,
          onSelect: () => setSleep({ mode: 'time', endsAt: Date.now() + m * 60_000 }),
        })),
        {
          id: 'sleep-track',
          label: 'End of track',
          checked: sleep?.mode === 'track',
          onSelect: () => setSleep({ mode: 'track' }),
        },
      ],
    },
    {
      kind: 'submenu',
      id: 'crossfade',
      label: crossfade ? `Crossfade (${crossfade} s)` : 'Crossfade (off)',
      icon: Waves,
      items: CROSSFADES.map((c) => ({
        id: `xf-${c}`,
        label: c === 0 ? 'Off (gapless)' : `${c} seconds`,
        checked: crossfade === c,
        onSelect: () => setCrossfade(c),
      })),
    },
    {
      kind: 'submenu',
      id: 'eq',
      label: `Equaliser (${EQ_PRESETS[eq].label})`,
      icon: SlidersHorizontal,
      items: [
        ...(eqBypassed
          ? [{ kind: 'label' as const, id: 'eq-note', label: 'Not available for this track' }]
          : []),
        ...EQ_PRESET_IDS.map((id) => ({
          id: `eq-${id}`,
          label: EQ_PRESETS[id].label,
          checked: eq === id,
          onSelect: () => setEqPreset(id),
        })),
      ],
    },
  ];
  return (
    <ActionMenuButton
      label="Playback options"
      icon={<SlidersHorizontal />}
      items={items}
      side={side}
      align="end"
    />
  );
}
