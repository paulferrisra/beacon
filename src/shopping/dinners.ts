import { dishesOf, type DinnerChoice } from '../components/dinners/choices';
import { isHeading } from '../recipes/model';
import type { MealPlanEntry } from '../types/meals';
import type { DraftDinner } from './draft';

/** Fork: every planned dish that has ingredients, sides included. */
export function dinnersToShop(entries: MealPlanEntry[], choices: DinnerChoice[]): DraftDinner[] {
  const byId = new Map(choices.map((choice) => [choice.id, choice]));
  return entries.filter((entry) => entry.meal_type === 'Dinner').flatMap((entry) => dishesOf(entry).flatMap((dish) => {
    const choice = dish.recipe_id ? byId.get(dish.recipe_id) : undefined;
    const ingredients = (choice?.ingredients ?? []).filter((line) => line.trim() && !isHeading(line));
    return ingredients.length > 0 ? [{ date: entry.date, name: dish.name, ingredients }] : [];
  }));
}
