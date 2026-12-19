/**
 * Fork: countdown bars on the dashboard, like Skylight's.
 *
 * A countdown is a title and a date, stored on the hub so every screen
 * shows the same ones. They come from the event editor ("Count down to
 * this"). Birthdays count down on their own from a month and a half out.
 */

export interface Countdown {
  id: string;
  title: string;
  /** YYYY-MM-DD, the event's first day. */
  date: string;
  /** YYYY-MM-DD the countdown was made; the bar fills from here. */
  since: string;
}

export interface CountdownBar {
  id: string;
  kind: 'event' | 'birthday';
  title: string;
  date: string;
  /** Whole days from today; 0 is today. */
  days: number;
  /** 0 when the countdown starts, 1 on the day. */
  progress: number;
  /** Birthdays: the age they turn, when the year of birth is known. */
  age?: number;
  color?: string;
}

/** Birthdays show this many days ahead. */
export const BIRTHDAY_LEAD_DAYS = 45;
/** At most this many bars, soonest first. */
export const MAX_BARS = 3;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The next birthday on or after today. 29 February falls on the 28th in other years. */
export function nextBirthday(birthday: string, today: string): { date: string; age: number } | null {
  if (!isDateKey(birthday)) return null;
  const [by, bm, bd] = birthday.split('-').map(Number);
  const ty = Number(today.slice(0, 4));
  for (const year of [ty, ty + 1]) {
    const day = bm === 2 && bd === 29 && !isLeap(year) ? 28 : bd;
    const date = `${year}-${String(bm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (date >= today) return { date, age: year - by };
  }
  return null;
}

export function normalizeCountdowns(value: unknown): Countdown[] {
  if (!Array.isArray(value)) return [];
  const out: Countdown[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const title = typeof r.title === 'string' ? r.title.trim().slice(0, 80) : '';
    if (!title || typeof r.id !== 'string' || !isDateKey(r.date)) continue;
    out.push({ id: r.id, title, date: r.date, since: isDateKey(r.since) ? r.since : r.date });
  }
  return out.slice(0, 30);
}

/** Same title and day as an event: that's how the editor finds its countdown. */
export function countdownFor(list: readonly Countdown[], title: string, date: string): Countdown | undefined {
  const name = title.trim().toLowerCase();
  return list.find((c) => c.date === date && c.title.trim().toLowerCase() === name);
}

export function countdownBars(
  countdowns: readonly Countdown[],
  members: readonly { id: string; name: string; birthday?: string; color?: string }[],
  today: string,
  max = MAX_BARS,
): CountdownBar[] {
  const bars: CountdownBar[] = [];
  for (const c of countdowns) {
    const days = daysBetween(today, c.date);
    if (days < 0) continue;
    const span = Math.max(1, daysBetween(c.since, c.date));
    bars.push({
      id: c.id,
      kind: 'event',
      title: c.title,
      date: c.date,
      days,
      progress: Math.min(1, Math.max(0, 1 - days / span)),
    });
  }
  for (const m of members) {
    const next = m.birthday ? nextBirthday(m.birthday, today) : null;
    if (!next) continue;
    const days = daysBetween(today, next.date);
    if (days > BIRTHDAY_LEAD_DAYS) continue;
    bars.push({
      id: `birthday-${m.id}`,
      kind: 'birthday',
      title: m.name,
      date: next.date,
      days,
      progress: 1 - days / BIRTHDAY_LEAD_DAYS,
      age: next.age > 0 ? next.age : undefined,
      color: m.color,
    });
  }
  return bars.sort((a, b) => a.days - b.days || a.title.localeCompare(b.title)).slice(0, max);
}
