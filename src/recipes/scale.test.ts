import { describe, expect, it } from 'vitest';
import { parseAmount, scaleIngredient } from './scale';

describe('scaleIngredient (fork)', () => {
  it('scales leading amounts in common forms', () => {
    expect(scaleIngredient('1 1/2 cups flour', 2)).toBe('3 cups flour');
    expect(scaleIngredient('½ tsp salt', 2)).toBe('1 tsp salt');
    expect(scaleIngredient('1½ dl mjölk', 2)).toBe('3 dl mjölk');
    expect(scaleIngredient('1,5 dl grädde', 3)).toBe('4,5 dl grädde');
    expect(scaleIngredient('2–3 cloves garlic', 2)).toBe('4–6 cloves garlic');
    expect(scaleIngredient('100g plain flour', 0.5)).toBe('50g plain flour');
    expect(scaleIngredient('1/2 dl ströbröd', 2)).toBe('1 dl ströbröd');
    expect(scaleIngredient('3/4 cup milk', 2)).toBe('1½ cup milk');
    expect(scaleIngredient('1 ½ tsp salt', 2)).toBe('3 tsp salt');
    expect(scaleIngredient('3 eggs', 0.5)).toBe('1½ eggs');
    expect(scaleIngredient('1 cup sugar', 1 / 3)).toBe('⅓ cup sugar');
  });

  it('leaves lines without a leading amount alone', () => {
    expect(scaleIngredient('Juice of 1 lemon', 2)).toBe('Juice of 1 lemon');
    expect(scaleIngredient('Salt to taste', 2)).toBe('Salt to taste');
    expect(scaleIngredient('2 eggs', 1)).toBe('2 eggs');
  });

  it('scales "to" ranges and the second measure', () => {
    expect(scaleIngredient('4 to 6 tablespoons/20 to 30 grams nutritional yeast', 2))
      .toBe('8 to 12 tablespoons/40 to 60 grams nutritional yeast');
    expect(scaleIngredient('1 cup (240 ml) milk', 2)).toBe('2 cup (480 ml) milk');
    expect(scaleIngredient('200g/7oz plain flour', 0.5)).toBe('100g/3½oz plain flour');
    expect(scaleIngredient('2 tablespoons/30 milliliters olive oil', 3)).toBe('6 tablespoons/90 milliliters olive oil');
    expect(scaleIngredient('2 eller 3 dl vatten', 2)).toBe('4 eller 6 dl vatten');
  });

  it('keeps pack sizes and per-item weights', () => {
    expect(scaleIngredient('1 (14-ounce/400-gram) block extra-firm tofu', 2)).toBe('2 (14-ounce/400-gram) block extra-firm tofu');
    expect(scaleIngredient('2 cans (15 oz each) chickpeas', 2)).toBe('4 cans (15 oz each) chickpeas');
    expect(scaleIngredient('1 lemon, zest and juice (about 3 tbsp)', 2)).toBe('2 lemon, zest and juice (about 3 tbsp)');
  });

  it('parses amounts', () => {
    expect(parseAmount('3/4')).toBe(0.75);
    expect(parseAmount('2 1/4')).toBe(2.25);
    expect(parseAmount('1/0')).toBeNull();
  });
});
