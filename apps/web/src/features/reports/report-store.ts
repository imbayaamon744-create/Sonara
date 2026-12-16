import type { ReportTargetType } from '@sonara/shared';
import { create } from 'zustand';

export interface ReportTarget {
  type: ReportTargetType;
  id: string;
  /** Shown in the dialog so people know what they're reporting. */
  label: string;
}

interface ReportState {
  target: ReportTarget | null;
  openReport: (target: ReportTarget) => void;
  close: () => void;
}

/** One report dialog for the whole app, opened from any menu. */
export const useReport = create<ReportState>()((set) => ({
  target: null,
  openReport: (target) => set({ target }),
  close: () => set({ target: null }),
}));
