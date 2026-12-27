import { addDays, startOfWeek } from 'date-fns';
import { localDayKey } from '../api/date-keys';
import type { MemberEarnings } from '../types/family';

/** Best first: most earned, then most chores done. */
export function compareEarnings(a: MemberEarnings, b: MemberEarnings): number {
  return b.total_cents - a.total_cents || b.chore_count - a.chore_count;
}

/** Each member's place. Equal results share a place, and the next one skips: 1, 1, 3. */
export function rankMembers(earnings: MemberEarnings[]): Map<string, number> {
  return new Map(
    earnings.map((e) => [e.member_id, 1 + earnings.filter((other) => compareEarnings(other, e) < 0).length]),
  );
}

/** First and last day of the week holding `now`, both counted, from the hub's week-start setting. */
export function choreWeekRange(now: Date, weekStartsOn: 0 | 1): [string, string] {
  const start = startOfWeek(now, { weekStartsOn });
  return [localDayKey(start), localDayKey(addDays(start, 6))];
}
