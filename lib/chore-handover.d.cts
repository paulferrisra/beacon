export interface ChoreHandover {
  chore_id: string;
  /** Whose chore it is, or '' when it belongs to nobody. */
  from: string;
  /** Who has it instead. */
  to: string;
  /** Chore day (YYYY-MM-DD) it was handed over. */
  day: string;
}

interface HandoverChore {
  id: string;
  assigned_to: string[];
  frequency?: string;
  daysOfWeek?: unknown;
}

export const HANDOVERS_KEY: 'beacon_chore_handovers';
export const HANDOVERS_FILE: string;
export function normalizeHandovers(value: unknown): ChoreHandover[];
export function activeHandovers(chore: HandoverChore, handovers: unknown, choreDay: string, weekStartsOn?: unknown): ChoreHandover[];
export function choresOnDay<T extends HandoverChore>(chores: readonly T[], handovers: unknown, choreDay: string, weekStartsOn?: unknown): T[];
export function isRestDayWithHandovers(
  chores: readonly HandoverChore[],
  handovers: unknown,
  memberId: string,
  choreDay: string,
  weekStartsOn?: unknown,
): boolean;
export function withHandover(handovers: unknown, change: {
  chore: HandoverChore;
  from: string;
  to: string;
  choreDay: string;
  weekStartsOn?: unknown;
}): ChoreHandover[];
