/**
 * Fork: sorting and filtering the recipe grid. Pure, so it can be tested.
 * "Had" means planned as a dinner before today, the same as the dinner picker.
 */
import type { CookbookRecipe, Season } from './model';

export const RECIPE_SORTS = ['name', 'oldest', 'recent', 'quickest', 'added'] as const;
export type RecipeSort = typeof RECIPE_SORTS[number];
export const TIME_LIMITS = [20, 40, 60] as const;

export interface RecipeFilters {
  /** At most this many minutes. */
  minutes: number | null;
  /** Either of these; empty means any. */
  seasons: Season[];
  favourite: boolean;
  regular: boolean;
  side: boolean;
  notHad: boolean;
}

export const NO_FILTERS: RecipeFilters = { minutes: null, seasons: [], favourite: false, regular: false, side: false, notHad: false };

export function isFiltered(f: RecipeFilters): boolean {
  return f.minutes != null || f.seasons.length > 0 || f.favourite || f.regular || f.side || f.notHad;
}

/** `since` is recipe id → days since it was last had. */
export function browseRecipes(
  recipes: CookbookRecipe[],
  { query, filters: f, sort, since }: { query: string; filters: RecipeFilters; sort: RecipeSort; since: Map<string, number> },
): CookbookRecipe[] {
  const q = query.trim().toLowerCase();
  const byName = (a: CookbookRecipe, b: CookbookRecipe) => a.name.localeCompare(b.name, 'sv');
  /** Ascending, with unknowns last whichever way it runs. */
  const by = (value: (r: CookbookRecipe) => number | null | undefined, direction = 1) => (a: CookbookRecipe, b: CookbookRecipe) => {
    const x = value(a);
    const y = value(b);
    if (x == null || y == null) return x == null && y == null ? byName(a, b) : x == null ? 1 : -1;
    return (x - y) * direction || byName(a, b);
  };
  const minutes = (r: CookbookRecipe) => r.totalMinutes || null;
  const order = {
    name: byName,
    oldest: by((r) => since.get(r.id), -1),
    recent: by((r) => since.get(r.id)),
    quickest: by(minutes),
    added: by((r) => Date.parse(r.addedAt) || null, -1),
  }[sort];

  return recipes
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.ingredients.some((line) => line.toLowerCase().includes(q)))
    .filter((r) => f.minutes == null || (minutes(r) ?? Infinity) <= f.minutes)
    .filter((r) => f.seasons.length === 0 || (r.season != null && f.seasons.includes(r.season)))
    .filter((r) => (!f.favourite || r.favourite === true) && (!f.regular || r.every != null))
    .filter((r) => (!f.side || r.side === true) && (!f.notHad || !since.has(r.id)))
    .sort(order);
}
