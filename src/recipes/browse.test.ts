import { describe, expect, it } from 'vitest';
import { browseRecipes, isFiltered, NO_FILTERS, type RecipeFilters, type RecipeSort } from './browse';
import type { CookbookRecipe } from './model';

const recipe = (id: string, more: Partial<CookbookRecipe> = {}): CookbookRecipe => ({
  id, name: id, ingredients: [], steps: [], addedAt: '2026-01-01T00:00:00Z', ...more,
});
const book = [
  recipe('Dahl', { totalMinutes: 30, season: 'winter', every: 14, ingredients: ['1 onion'] }),
  recipe('Broth', { totalMinutes: 640, season: 'winter', addedAt: '2026-03-01T00:00:00Z' }),
  recipe('Gazpacho', { totalMinutes: 20, season: 'summer', favourite: true, addedAt: '2026-02-01T00:00:00Z' }),
  recipe('Naan', { side: true }),
];
const since = new Map([['Dahl', 3], ['Gazpacho', 60]]);
const list = (filters: Partial<RecipeFilters> = {}, sort: RecipeSort = 'name', query = '') => (
  browseRecipes(book, { query, filters: { ...NO_FILTERS, ...filters }, sort, since }).map((r) => r.id)
);

describe('browseRecipes', () => {
  it('sorts, with recipes that have no date or time last', () => {
    expect(list()).toEqual(['Broth', 'Dahl', 'Gazpacho', 'Naan']);
    expect(list({}, 'oldest')).toEqual(['Gazpacho', 'Dahl', 'Broth', 'Naan']);
    expect(list({}, 'recent')).toEqual(['Dahl', 'Gazpacho', 'Broth', 'Naan']);
    expect(list({}, 'quickest')).toEqual(['Gazpacho', 'Dahl', 'Broth', 'Naan']);
    expect(list({}, 'added')).toEqual(['Broth', 'Gazpacho', 'Dahl', 'Naan']);
  });

  it('filters by time, leaving out recipes without one', () => {
    expect(list({ minutes: 20 })).toEqual(['Gazpacho']);
    expect(list({ minutes: 60 })).toEqual(['Dahl', 'Gazpacho']);
  });

  it('takes either season when both are on', () => {
    expect(list({ seasons: ['winter'] })).toEqual(['Broth', 'Dahl']);
    expect(list({ seasons: ['winter', 'summer'] })).toEqual(['Broth', 'Dahl', 'Gazpacho']);
  });

  it('filters by the planning settings and history', () => {
    expect(list({ favourite: true })).toEqual(['Gazpacho']);
    expect(list({ regular: true })).toEqual(['Dahl']);
    expect(list({ side: true })).toEqual(['Naan']);
    expect(list({ notHad: true })).toEqual(['Broth', 'Naan']);
  });

  it('combines filters with the search', () => {
    expect(list({ seasons: ['winter'], minutes: 40 })).toEqual(['Dahl']);
    expect(list({}, 'name', 'onion')).toEqual(['Dahl']);
    expect(list({ side: true }, 'name', 'onion')).toEqual([]);
  });

  it('knows when a filter is on, and leaves the cookbook order alone', () => {
    expect(isFiltered(NO_FILTERS)).toBe(false);
    expect(isFiltered({ ...NO_FILTERS, seasons: ['winter'] })).toBe(true);
    expect(book[0].id).toBe('Dahl');
  });
});
