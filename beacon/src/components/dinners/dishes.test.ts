import { describe, expect, it } from 'vitest';
import { dishesOf, expandDinners, extrasOf, recentDinners } from './choices';
import type { MealPlanEntry } from '../../types/meals';

const dinner = (date: string, name: string, extras?: unknown): MealPlanEntry =>
  ({ date, meal_type: 'Dinner', name, recipe_id: name.toLowerCase(), extras } as MealPlanEntry);

describe('dinners with more than one dish (fork)', () => {
  it('lists the main dish then the extras', () => {
    const entry = dinner('2027-01-10', 'Dal', [{ name: 'Naan', recipe_id: 'naan' }, { name: 'Raita' }]);
    expect(dishesOf(entry)).toEqual([
      { name: 'Dal', recipe_id: 'dal' },
      { name: 'Naan', recipe_id: 'naan' },
      { name: 'Raita', recipe_id: null },
    ]);
  });

  it('ignores malformed extras', () => {
    expect(extrasOf(dinner('2027-01-10', 'Dal', 'nope'))).toEqual([]);
    expect(extrasOf(dinner('2027-01-10', 'Dal', [null, { name: '' }, { name: 'Naan' }]))).toEqual([{ name: 'Naan', recipe_id: null }]);
  });

  it('counts side dishes in recent dinners', () => {
    const entries = expandDinners([dinner('2027-01-08', 'Dal', [{ name: 'Naan', recipe_id: 'naan' }])]);
    const choices = [
      { id: 'dal', name: 'Dal', ingredients: [], cookable: true },
      { id: 'naan', name: 'Naan', ingredients: [], cookable: true },
    ];
    expect(recentDinners(entries, choices, '2027-01-10').map((r) => r.choice.name).sort()).toEqual(['Dal', 'Naan']);
  });
});
