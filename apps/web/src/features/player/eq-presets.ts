/** Centre frequencies (Hz). First is a low shelf, last a high shelf, the rest peaking filters. */
export const EQ_BANDS = [60, 150, 400, 1000, 2400, 6000, 15000] as const;

export const EQ_PRESETS = {
  flat: { label: 'Flat (off)', gains: [0, 0, 0, 0, 0, 0, 0] },
  bassBoost: { label: 'Bass boost', gains: [6, 4.5, 2, 0, 0, 0, 0] },
  bassReduce: { label: 'Bass reducer', gains: [-6, -4, -2, 0, 0, 0, 0] },
  vocal: { label: 'Vocal', gains: [-2, -1, 1.5, 3.5, 3, 1, 0] },
  treble: { label: 'Treble boost', gains: [0, 0, 0, 0.5, 2.5, 4.5, 6] },
  rock: { label: 'Rock', gains: [4, 2.5, -1.5, -1, 1.5, 3, 4] },
  electronic: { label: 'Electronic', gains: [4.5, 3.5, 0, -1.5, 1.5, 3.5, 4.5] },
  acoustic: { label: 'Acoustic', gains: [3, 2, 1, 1.5, 2.5, 2, 1.5] },
  lateNight: { label: 'Late night (soft)', gains: [2, 1, 0, -0.5, -1.5, -3, -4] },
} as const satisfies Record<string, { label: string; gains: readonly number[] }>;

export type EqPresetId = keyof typeof EQ_PRESETS;
export const EQ_PRESET_IDS = Object.keys(EQ_PRESETS) as EqPresetId[];

/** null = equaliser off (no Web Audio graph — best for background playback and CORS). */
export const eqGains = (id: EqPresetId): readonly number[] | null =>
  id === 'flat' ? null : EQ_PRESETS[id].gains;
