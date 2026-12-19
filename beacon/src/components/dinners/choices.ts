/**
 * Fork: what the dinner picker lists. Pure, so it can be tested.
 */
import type { CookbookRecipe } from '../../recipes/model';
import type { BeaconRecipe, MealPlanEntry } from '../../types/meals';

export interface DinnerChoice {
  /** br_ id, or '' for a free-text dinner from the history. */
  id: string;
  name: string;
  image?: string;
  totalMinutes?: number | null;
  ingredients: string[];
  /** In the cookbook, so it can open the cook view. */
  cookable: boolean;
  favourite?: boolean;
  every?: number;
}

export const QUICK_MINUTES = 40;

/** Cookbook recipes first, plus planner-only recipes (made in the old meal editor), A–Z. */
export function allChoices(cookbook: CookbookRecipe[], planner: BeaconRecipe[]): DinnerChoice[] {
  const seen = new Set<string>();
  const out: DinnerChoice[] = [];
  for (const recipe of cookbook) {
    seen.add(recipe.id);
    out.push({
      id: recipe.id,
      name: recipe.name,
      image: recipe.image,
      totalMinutes: recipe.totalMinutes,
      ingredients: recipe.ingredients,
      cookable: true,
      favourite: recipe.favourite,
      every: recipe.every,
    });
  }
  for (const recipe of planner) {
    if (seen.has(recipe.id) || !recipe.name) continue;
    out.push({ id: recipe.id, name: recipe.name, ingredients: recipe.ingredients, cookable: false });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

export function matches(choice: DinnerChoice, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return choice.name.toLowerCase().includes(q) || choice.ingredients.some((line) => line.toLowerCase().includes(q));
}

export interface RecentDinner {
  choice: DinnerChoice;
  /** Days before `today`. */
  daysAgo: number;
}

export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Dinners from the last `days` days before today, newest first, each dish once. */
export function recentDinners(
  entries: MealPlanEntry[],
  choices: DinnerChoice[],
  today: string,
  days = 28,
): RecentDinner[] {
  const byId = new Map(choices.map((choice) => [choice.id, choice]));
  const todayN = dayNumber(today);
  const seen = new Set<string>();
  const out: RecentDinner[] = [];
  const past = entries
    .filter((entry) => entry.meal_type === 'Dinner' && entry.name && entry.date < today)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const entry of past) {
    const daysAgo = todayN - dayNumber(entry.date);
    if (daysAgo > days) break;
    const known = typeof entry.recipe_id === 'string' ? byId.get(entry.recipe_id) : undefined;
    const key = known ? known.id : entry.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      daysAgo,
      choice: known ?? { id: '', name: entry.name, ingredients: [], cookable: false },
    });
  }
  return out;
}
