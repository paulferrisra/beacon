import { describe, expect, it } from 'vitest';
import { normalizeRecipe, seasonOf } from './model';

const base = { id: 'br_test1234', name: 'Dal', ingredients: ['lentils'], steps: [] };

describe('cookbook recipe planning fields (fork)', () => {
  it('turns weekly regulars into fortnightly ones', () => {
    expect(normalizeRecipe({ ...base, every: 7 })?.every).toBe(14);
    expect(normalizeRecipe({ ...base, every: 28 })?.every).toBe(28);
    expect(normalizeRecipe({ ...base, every: 3 })?.every).toBeUndefined();
  });

  it('keeps side, season and goes-with, and a side has no How often', () => {
    const r = normalizeRecipe({ ...base, side: true, every: 14, season: 'winter', goesWith: ['br_naan1', 'br_naan1', 'br_test1234', 'nope'] });
    expect(r).toMatchObject({ side: true, season: 'winter', goesWith: ['br_naan1'] });
    expect(r?.every).toBeUndefined();
    expect(normalizeRecipe({ ...base, season: 'autumn', goesWith: [] })).not.toHaveProperty('season');
  });

  it('splits the year at April and October', () => {
    expect(seasonOf('2027-03-31')).toBe('winter');
    expect(seasonOf('2027-04-01')).toBe('summer');
    expect(seasonOf('2027-09-30')).toBe('summer');
    expect(seasonOf('2027-10-01')).toBe('winter');
  });
});
