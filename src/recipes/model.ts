/**
 * Fork: the cookbook. Full recipes live under their own data key so Beacon's
 * own recipe store (name + ingredients, used by the meal planner) stays as
 * upstream expects. Each cookbook recipe also exists there with the same id.
 */

export interface RecipeStep {
  /** Heading the step sits under, e.g. "For the sauce". */
  section?: string;
  text: string;
}

export interface CookbookRecipe {
  /** br_… – the same id as in Beacon's recipe store. */
  id: string;
  name: string;
  description?: string;
  /** beacon-recipe-image/<file>, stored on the hub. */
  image?: string;
  sourceUrl?: string;
  sourceName?: string;
  author?: string;
  /** As the source says it, e.g. "4 servings" or "Makes 12". */
  servings?: string;
  totalMinutes?: number | null;
  /** One line each. A line ending in ":" is a heading ("For the dressing:"). */
  ingredients: string[];
  steps: RecipeStep[];
  addedAt: string;
  /** A dish the family wants to keep coming back to. */
  favourite?: boolean;
  /** A regular: suggest it every 14 or 28 days. */
  every?: RepeatDays;
  /** A side or snack: never suggested on its own. */
  side?: true;
  /** Suggested only in its half of the year, and ahead of other dishes then. */
  season?: Season;
  /** Other recipes (br_ ids) that come with it when it's suggested. */
  goesWith?: string[];
  /** Who emailed it in. Shows a New tag until someone dismisses it. */
  fromEmail?: string;
}

export type RepeatDays = 14 | 28;
export const REPEAT_DAYS: readonly RepeatDays[] = [14, 28];
export type Season = 'winter' | 'summer';
export const SEASONS: readonly Season[] = ['winter', 'summer'];
export const MAX_GOES_WITH = 6;

/** Northern Europe: summer is April to September, winter October to March. */
export function seasonOf(date: string): Season {
  const month = Number(date.slice(5, 7));
  return month >= 4 && month <= 9 ? 'summer' : 'winter';
}

/** Weekly regulars were dropped: they become fortnightly. */
function repeatOf(value: unknown): RepeatDays | undefined {
  if (value === 7) return 14;
  return REPEAT_DAYS.includes(value as RepeatDays) ? value as RepeatDays : undefined;
}

export interface CookbookStore {
  schema_version: 1;
  recipes: CookbookRecipe[];
}

export const COOKBOOK_KEY = 'fork_cookbook';

export function createRecipeId(): string {
  return `br_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function isHeading(line: string): boolean {
  return /:\s*$/.test(line) && line.length < 60;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Draft from an import or the editor → a clean recipe. Null when there's nothing to cook. */
export function normalizeRecipe(value: unknown, fallbackId?: string): CookbookRecipe | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const name = text(record.name, 200);
  const ingredients = Array.isArray(record.ingredients)
    ? record.ingredients.map((line) => text(line, 300)).filter(Boolean).slice(0, 150)
    : [];
  const steps: RecipeStep[] = Array.isArray(record.steps)
    ? record.steps.flatMap((step): RecipeStep[] => {
      if (typeof step === 'string') return step.trim() ? [{ text: step.trim().slice(0, 2000) }] : [];
      if (!step || typeof step !== 'object') return [];
      const row = step as Record<string, unknown>;
      const body = text(row.text, 2000);
      if (!body) return [];
      const section = text(row.section, 120);
      return [section ? { section, text: body } : { text: body }];
    }).slice(0, 100)
    : [];
  if (!name || (ingredients.length === 0 && steps.length === 0)) return null;
  const id = typeof record.id === 'string' && /^br_[a-z0-9]{4,40}$/.test(record.id) ? record.id : (fallbackId ?? createRecipeId());
  const minutes = Number(record.totalMinutes);
  const image = text(record.image, 200);
  const sourceUrl = text(record.sourceUrl, 2000);
  return {
    id,
    name,
    description: text(record.description, 600) || undefined,
    image: /^beacon-recipe-image\/[a-z0-9_-]+\.(jpg|png|webp)$/.test(image) ? image : undefined,
    sourceUrl: /^https?:\/\//.test(sourceUrl) ? sourceUrl : undefined,
    sourceName: text(record.sourceName, 120) || undefined,
    author: text(record.author, 120) || undefined,
    servings: text(record.servings, 60) || undefined,
    totalMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
    ingredients,
    steps,
    addedAt: text(record.addedAt, 40) || new Date().toISOString(),
    ...(record.favourite === true ? { favourite: true } : {}),
    ...(record.side === true ? { side: true as const } : {}),
    ...(record.side !== true && repeatOf(record.every) ? { every: repeatOf(record.every) } : {}),
    ...(SEASONS.includes(record.season as Season) ? { season: record.season as Season } : {}),
    ...goesWithOf(record.goesWith, id),
    ...(text(record.fromEmail, 60) ? { fromEmail: text(record.fromEmail, 60) } : {}),
  };
}

function goesWithOf(value: unknown, self: string): { goesWith?: string[] } {
  if (!Array.isArray(value)) return {};
  const ids = [...new Set(value.filter((v): v is string => typeof v === 'string' && /^br_[a-z0-9]{4,40}$/.test(v) && v !== self))]
    .slice(0, MAX_GOES_WITH);
  return ids.length ? { goesWith: ids } : {};
}

export function cookbookOf(value: unknown): CookbookRecipe[] {
  if (!value || typeof value !== 'object') return [];
  const recipes = (value as { recipes?: unknown }).recipes;
  if (!Array.isArray(recipes)) return [];
  const out: CookbookRecipe[] = [];
  for (const row of recipes) {
    const recipe = normalizeRecipe(row, '');
    if (recipe && recipe.id) out.push(recipe);
  }
  return out;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (!minutes) return '';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
