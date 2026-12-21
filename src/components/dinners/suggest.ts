/**
 * Fork: dinner suggestions from the meal plan's own history. Plain rules, no
 * AI, and each suggestion says which rule picked it:
 *  1. Regulars that are due ("every 2 weeks"), most overdue first.
 *  2. Recipes emailed in and never planned yet, so they aren't missed.
 *  3. Favourites not had for six weeks or more, longest gap first.
 *  4. Something new – never planned – at most one a week.
 *  5. Everything else, longest since it was last planned.
 * Never: sides and snacks, a winter or summer dish out of its season,
 * anything within 10 days of when it was (or will be) planned, or already on
 * this week's plan. Within each rule, dishes for this season go first, then
 * (Monday to Thursday) quick ones. A suggestion brings the recipes it goes
 * with. A planned dinner counts as cooked once its day has passed.
 */
import { seasonOf, type Season } from '../../recipes/model';
import type { MealPlanEntry } from '../../types/meals';
import { dayNumber, QUICK_MINUTES, type DinnerChoice } from './choices';

export const VARIETY_DAYS = 10;
export const MISSED_DAYS = 42;

export type SuggestionReason =
  | { kind: 'due'; every: number }
  /** lastDay: day number it was last planned before the suggested day. */
  | { kind: 'missed'; lastDay: number | null }
  /** from: who emailed it in, when it came by email. */
  | { kind: 'new'; from?: string }
  | { kind: 'gap'; lastDay: number | null };

export interface Suggestion {
  choice: DinnerChoice;
  reason: SuggestionReason;
  /** Set when it's a winter or summer dish (and so in season). */
  season?: Season;
  /** The recipes it goes with, planned as extra dishes. */
  extras: DinnerChoice[];
}

export interface SuggestContext {
  choices: DinnerChoice[];
  entries: MealPlanEntry[];
  /** The seven dates (YYYY-MM-DD) of the week being planned. */
  weekDates: string[];
}

/** recipe id → day numbers it is planned on (past and future). */
function historyOf(entries: MealPlanEntry[]): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const entry of entries) {
    if (entry.meal_type !== 'Dinner' || typeof entry.recipe_id !== 'string' || !entry.name) continue;
    const list = map.get(entry.recipe_id) ?? [];
    list.push(dayNumber(entry.date));
    map.set(entry.recipe_id, list);
  }
  return map;
}

function isQuick(choice: DinnerChoice): boolean {
  return choice.totalMinutes != null && choice.totalMinutes > 0 && choice.totalMinutes <= QUICK_MINUTES;
}

/** Monday (1) to Thursday (4). */
function isWeeknight(date: string): boolean {
  const day = new Date(dayNumber(date) * 86_400_000).getUTCDay();
  return day >= 1 && day <= 4;
}

export function suggestFor(date: string, ctx: SuggestContext, options: { newTaken?: boolean } = {}): Suggestion[] {
  const target = dayNumber(date);
  const history = historyOf(ctx.entries);
  const week = new Set(ctx.weekDates.map(dayNumber));
  const planned = ctx.entries.find((e) => e.date === date && e.meal_type === 'Dinner');
  const weekNew = options.newTaken ?? ctx.choices.some((choice) => {
    const days = history.get(choice.id);
    return days && days.every((d) => week.has(d)) && days.some((d) => week.has(d) && d !== target);
  });

  const season = seasonOf(date);
  const byId = new Map(ctx.choices.map((choice) => [choice.id, choice]));
  const extrasOf = (choice: DinnerChoice) => (choice.goesWith ?? [])
    .map((id) => byId.get(id))
    .filter((c): c is DinnerChoice => !!c && c.id !== choice.id);
  const make = (choice: DinnerChoice, reason: SuggestionReason): Suggestion => ({
    choice,
    reason,
    extras: extrasOf(choice),
    ...(choice.season ? { season: choice.season } : {}),
  });

  const tiers: { rank: number; sort: number; s: Suggestion }[] = [];
  const later: { sort: number; s: Suggestion }[] = [];

  for (const choice of ctx.choices) {
    if (!choice.id || choice.side) continue;
    if (choice.season && choice.season !== season) continue;
    if (planned && (planned.recipe_id === choice.id)) continue;
    const days = (history.get(choice.id) ?? []).filter((d) => d !== target);
    if (days.some((d) => week.has(d))) continue;
    const before = days.filter((d) => d < target);
    const after = days.filter((d) => d > target);
    const since = before.length ? target - Math.max(...before) : null;
    const until = after.length ? Math.min(...after) - target : null;

    if (choice.every) {
      const due = (since === null || since >= choice.every) && (until === null || until >= choice.every);
      if (due) tiers.push({ rank: 1, sort: -(since ?? 10_000), s: make(choice, { kind: 'due', every: choice.every }) });
      continue;
    }
    if ((since !== null && since < VARIETY_DAYS) || (until !== null && until < VARIETY_DAYS)) continue;

    const lastDay = before.length ? Math.max(...before) : null;
    if (choice.fromEmail && days.length === 0) {
      tiers.push({ rank: 2, sort: 0, s: make(choice, { kind: 'new', from: choice.fromEmail }) });
    } else if (choice.favourite && (since === null || since >= MISSED_DAYS)) {
      tiers.push({ rank: 3, sort: -(since ?? 10_000), s: make(choice, { kind: 'missed', lastDay }) });
    } else if (days.length === 0) {
      if (!weekNew) tiers.push({ rank: 4, sort: choice.cookable ? 0 : 1, s: make(choice, { kind: 'new' }) });
      else later.push({ sort: 0, s: make(choice, { kind: 'gap', lastDay: null }) });
    } else {
      tiers.push({ rank: 5, sort: -(since ?? 10_000), s: make(choice, { kind: 'gap', lastDay }) });
    }
  }

  const quickFirst = isWeeknight(date);
  const ordered = tiers.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.rank > 1) {
      const sa = a.s.season ? 0 : 1;
      const sb = b.s.season ? 0 : 1;
      if (sa !== sb) return sa - sb;
    }
    if (quickFirst && a.rank > 1) {
      const qa = isQuick(a.s.choice) ? 0 : 1;
      const qb = isQuick(b.s.choice) ? 0 : 1;
      if (qa !== qb) return qa - qb;
    }
    return a.sort - b.sort || a.s.choice.name.localeCompare(b.s.choice.name, 'sv');
  });
  const out = ordered.map((row) => row.s);
  // Only the first "new" counts as new; the rest wait for another week. Emailed ones don't count.
  const plainNew = (s: Suggestion) => s.reason.kind === 'new' && !s.reason.from;
  const firstNew = out.findIndex(plainNew);
  const extraNew = out.filter((s, i) => plainNew(s) && i !== firstNew)
    .map((s) => ({ ...s, reason: { kind: 'gap', lastDay: null } as SuggestionReason }));
  return [...out.filter((s, i) => !plainNew(s) || i === firstNew), ...later.map((l) => l.s), ...extraNew];
}

/** recipe id → days since it was last planned, counting only days before `today`. */
export function daysSinceLast(entries: MealPlanEntry[], today: string): Map<string, number> {
  const now = dayNumber(today);
  const out = new Map<string, number>();
  for (const [id, days] of historyOf(entries)) {
    const past = days.filter((d) => d < now);
    if (past.length) out.set(id, now - Math.max(...past));
  }
  return out;
}

export interface DaySuggestion {
  suggestion: Suggestion;
  /** How many there were to choose from, for Swap. */
  total: number;
}

/**
 * One suggestion per empty day, worked out in order so two days never get
 * the same dish and a regular isn't suggested twice in its interval.
 * `skips[date]` is how many times Swap was pressed for that day.
 */
export function suggestWeek(emptyDates: string[], ctx: SuggestContext, skips: Record<string, number> = {}): Record<string, DaySuggestion> {
  const out: Record<string, DaySuggestion> = {};
  let entries = ctx.entries;
  let newTaken: boolean | undefined;
  for (const date of emptyDates) {
    const list = suggestFor(date, { ...ctx, entries }, newTaken === undefined ? {} : { newTaken });
    if (list.length === 0) continue;
    const pick = list[(skips[date] ?? 0) % list.length];
    out[date] = { suggestion: pick, total: list.length };
    if (pick.reason.kind === 'new' && !pick.reason.from) newTaken = true;
    entries = [
      ...entries,
      ...[pick.choice, ...pick.extras].map((c): MealPlanEntry => ({ date, meal_type: 'Dinner', name: c.name, recipe_id: c.id })),
    ];
  }
  return out;
}
