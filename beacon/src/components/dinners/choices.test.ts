import { describe, expect, it } from 'vitest';
import { allChoices, matches, recentDinners } from './choices';

const cookbook = [
  { id: 'br_burger1', name: 'Veggie burgers', ingredients: ['halloumi'], steps: [], addedAt: '', totalMinutes: 30 },
  { id: 'br_curry01', name: 'Curry', ingredients: ['lentils'], steps: [], addedAt: '' },
];
const planner = [{ id: 'br_burger1', name: 'Veggie burgers', ingredients: [] }, { id: 'br_soup0001', name: 'Ärtsoppa', ingredients: ['ärtor'] }];

describe('dinner choices (fork)', () => {
  it('merges the cookbook and planner recipes A–Z', () => {
    const all = allChoices(cookbook, planner);
    expect(all.map((c) => [c.name, c.cookable])).toEqual([['Curry', true], ['Veggie burgers', true], ['Ärtsoppa', false]]);
    expect(all.filter((c) => matches(c, 'HALLOUMI')).map((c) => c.name)).toEqual(['Veggie burgers']);
  });

  it('lists recent dinners once each, newest first', () => {
    const all = allChoices(cookbook, planner);
    const recent = recentDinners([
      { date: '2026-12-18', meal_type: 'Dinner', name: 'Veggie burgers', recipe_id: 'br_burger1' },
      { date: '2026-12-10', meal_type: 'Dinner', name: 'Veggie burgers', recipe_id: 'br_burger1' },
      { date: '2026-12-12', meal_type: 'Dinner', name: 'Takeaway' },
      { date: '2026-12-12', meal_type: 'Lunch', name: 'Curry', recipe_id: 'br_curry01' },
      { date: '2026-12-19', meal_type: 'Dinner', name: 'Curry', recipe_id: 'br_curry01' },
      { date: '2026-10-01', meal_type: 'Dinner', name: 'Old' },
    ], all, '2026-12-19');
    expect(recent.map((r) => [r.choice.name, r.daysAgo, r.choice.cookable])).toEqual([
      ['Veggie burgers', 1, true],
      ['Takeaway', 7, false],
    ]);
  });
});
