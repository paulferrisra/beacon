/**
 * Fork: the pure parts of the Today dashboard – which event is "next up",
 * when a photo was taken (from its file name), and chore progress per person.
 */
import type { CalendarEvent } from '../types';
import type { Chore, FamilyMember } from '../types/family';
import type { Photo } from '../types/photos';

export interface NextUp {
  event: CalendarEvent;
  /** True while it's on now; false when it starts later today. */
  now: boolean;
  /** Whole minutes until it starts (0 when on now). */
  minutes: number;
}

function endOfDay(now: Date): number {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  return end.getTime();
}

/**
 * The next timed event that starts later today. When nothing else is on
 * today, the one on now. All-day events never count.
 */
export function pickNextUp(events: CalendarEvent[], now: Date): NextUp | null {
  const at = now.getTime();
  const dayEnd = endOfDay(now);
  const timed = events
    .filter((e) => !e.allDay)
    .map((e) => ({ e, start: Date.parse(e.start), end: Date.parse(e.end) }))
    .filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end));
  const upcoming = timed
    .filter((x) => x.start > at && x.start < dayEnd)
    .sort((a, b) => a.start - b.start)[0];
  if (upcoming) {
    return { event: upcoming.e, now: false, minutes: Math.ceil((upcoming.start - at) / 60_000) };
  }
  const current = timed
    .filter((x) => x.start <= at && x.end > at)
    .sort((a, b) => a.end - b.end)[0];
  return current ? { event: current.e, now: true, minutes: 0 } : null;
}

const NAME_DATE = /(?:^|[^\d])((?:19|20)\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)/;

/**
 * When a photo was taken, from names phones give them: 20211005_143000.jpg,
 * IMG_20211005_..., PXL_20211005..., 2021-10-05 14.30.00.jpg. Null otherwise.
 */
export function photoTakenOn(photo: Pick<Photo, 'url' | 'caption' | 'date'>): { year: number; month: number; day: number } | null {
  const sources = [photo.date, photo.caption, decodeURIComponent(photo.url.split('?')[0].split('/').pop() ?? '')];
  for (const text of sources) {
    if (!text) continue;
    const m = NAME_DATE.exec(text);
    if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }
  return null;
}

/** Photos taken on this day in an earlier year, with how many years ago. */
export function onThisDay(photos: Photo[], now: Date): { photo: Photo; yearsAgo: number }[] {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const out: { photo: Photo; yearsAgo: number }[] = [];
  for (const photo of photos) {
    const taken = photoTakenOn(photo);
    if (taken && taken.month === month && taken.day === day && taken.year < now.getFullYear()) {
      out.push({ photo, yearsAgo: now.getFullYear() - taken.year });
    }
  }
  return out;
}

export interface ChoreRing {
  id: string;
  name: string;
  color: string;
  done: number;
  total: number;
}

/** Done and total chores per family member, plus "Anyone" for unassigned ones. */
export function choreRings(chores: Chore[], completed: ReadonlySet<string>, members: FamilyMember[], anyoneLabel: string, progressFor?: (memberId: string) => { completed: number; total: number }): ChoreRing[] {
  const rings: ChoreRing[] = [];
  for (const member of members) {
    const mine = chores.filter((c) => c.assigned_to.includes(member.id));
    if (mine.length === 0) continue;
    const progress = progressFor?.(member.id);
    if (progress?.total === 0) continue;
    rings.push({
      id: member.id,
      name: member.name,
      color: member.color,
      done: progress?.completed ?? mine.filter((c) => completed.has(c.id)).length,
      total: progress?.total ?? mine.length,
    });
  }
  const anyone = chores.filter((c) => c.assigned_to.length === 0);
  if (anyone.length > 0) {
    rings.push({
      id: 'anyone',
      name: anyoneLabel,
      color: 'var(--text-muted)',
      done: anyone.filter((c) => completed.has(c.id)).length,
      total: anyone.length,
    });
  }
  return rings;
}

/** Minutes to allow for parking and walking in, on top of the drive. */
export const LEAVE_BUFFER_MIN = 5;
/** Ask for drive time only for events this close, so Waze isn't asked all day. */
export const TRAVEL_LOOKAHEAD_MIN = 180;

export type LeaveAdvice =
  | { kind: 'now'; drive: number }
  | { kind: 'in'; minutes: number; drive: number }
  | { kind: 'at'; time: number; drive: number };

/** When to leave for an event that starts at `start` with a `drive`-minute drive. */
export function leaveAdvice(start: number, drive: number, now: number): LeaveAdvice {
  const leaveAt = start - (drive + LEAVE_BUFFER_MIN) * 60_000;
  const minutes = Math.floor((leaveAt - now) / 60_000);
  if (minutes <= 0) return { kind: 'now', drive };
  if (minutes <= 60) return { kind: 'in', minutes, drive };
  return { kind: 'at', time: leaveAt, drive };
}
