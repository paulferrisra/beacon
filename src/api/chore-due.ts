/**
 * SPA view of lib/chore-due.cjs. The add-on server, voice endpoints, and
 * MCP tools require the same file.
 */
import {
  choreDayStatus as choreDayStatusJs,
  choreWeekStart as choreWeekStartJs,
  coveringCompletions as coveringCompletionsJs,
  frequencyOf as frequencyOfJs,
  isRestDayFor as isRestDayForJs,
  isScheduledOn as isScheduledOnJs,
  normalizeDaysOfWeek as normalizeDaysOfWeekJs,
  normalizeWeekStartsOn as normalizeWeekStartsOnJs,
} from '../../lib/chore-due.cjs';
import type { Chore } from '../types/family';

type ChoreSchedule = { id: string; frequency?: Chore['frequency']; daysOfWeek?: number[] };
type CompletionLike = {
  chore_id?: string;
  member_id?: string;
  completed_at?: string;
  by?: string;
};

export type ChoreDayState = 'due' | 'done' | 'retired' | 'unscheduled';

/** `due` and `done` are on today's chart; `retired` and `unscheduled` are not. */
export function isOnChart(state: ChoreDayState): boolean {
  return state === 'due' || state === 'done';
}

export interface ChoreDayStatus {
  state: ChoreDayState;
  due: boolean;
}

export function normalizeWeekStartsOn(value: unknown): 0 | 1 {
  return normalizeWeekStartsOnJs(value);
}

/** Weekdays a chore runs on (0 Sunday–6 Saturday), sorted. Empty means every day. */
export function normalizeDaysOfWeek(value: unknown): number[] {
  return normalizeDaysOfWeekJs(value);
}

export function isScheduledOn(chore: Pick<Chore, 'daysOfWeek'> | null | undefined, choreDay: string): boolean {
  return isScheduledOnJs(chore, choreDay);
}

export function isRestDayFor(
  chores: ReadonlyArray<Pick<Chore, 'assigned_to' | 'frequency' | 'daysOfWeek'>>,
  memberId: string,
  choreDay: string,
): boolean {
  return isRestDayForJs(chores, memberId, choreDay);
}

export function frequencyOf(chore: Pick<Chore, 'frequency'> | null | undefined): Chore['frequency'] {
  return frequencyOfJs(chore);
}

export function choreWeekStart(choreDay: string, weekStartsOn?: unknown): string {
  return choreWeekStartJs(choreDay, weekStartsOn);
}

export function choreDayStatus(input: {
  chore: ChoreSchedule | null | undefined;
  choreDay: string;
  completions: readonly CompletionLike[];
  memberId: string | null;
  timeZone?: string | null;
  resetTime?: string | null;
  weekStartsOn?: unknown;
}): ChoreDayStatus {
  return choreDayStatusJs(input);
}

export function coveringCompletions<T extends CompletionLike>(input: {
  chore: ChoreSchedule | null | undefined;
  choreDay: string;
  completions: readonly T[];
  memberId: string | null;
  timeZone?: string | null;
  resetTime?: string | null;
  weekStartsOn?: unknown;
}): T[] {
  return coveringCompletionsJs(input) as T[];
}

/** Fork: chores are shown, and celebrated, by how often they come round. */
export type ChorePeriod = Exclude<Chore['frequency'], 'once'>;

/** A one-time chore is made when it needs doing, so it belongs to today until it's done. */
export function chorePeriod(chore: Pick<Chore, 'frequency'> | null | undefined): ChorePeriod {
  const frequency = frequencyOf(chore);
  return frequency === 'once' ? 'daily' : frequency;
}

/** One key per day, week or month, so each is celebrated once. */
export function chorePeriodKey(period: ChorePeriod, choreDay: string, weekStartsOn?: unknown): string {
  if (period === 'weekly') return choreWeekStart(choreDay, weekStartsOn);
  if (period === 'monthly') return choreDay.slice(0, 7);
  return choreDay;
}

/**
 * Fork: whether a chore can still be done in the current day, week or month.
 * A weekly chore set for Saturday is still to do on Monday, but one set for
 * Monday and missed can't hold up the rest of the week.
 */
export function isLeftInPeriod(input: Parameters<typeof choreDayStatus>[0]): boolean {
  const { chore, choreDay, weekStartsOn } = input;
  const period = chorePeriod(chore as Chore);
  if (period === 'daily') return choreDayStatus(input).due;
  if (coveringCompletions(input).length > 0) return false;
  const key = chorePeriodKey(period, choreDay, weekStartsOn);
  const day = new Date(`${choreDay}T00:00:00Z`);
  for (;;) {
    const iso = day.toISOString().slice(0, 10);
    if (chorePeriodKey(period, iso, weekStartsOn) !== key) return false;
    if (isScheduledOn(chore, iso)) return true;
    day.setUTCDate(day.getUTCDate() + 1);
  }
}
