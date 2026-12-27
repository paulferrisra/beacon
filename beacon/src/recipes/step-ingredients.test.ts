import { describe, expect, it } from 'vitest';
import { matchStepIngredients } from './step-ingredients';

/** The lines a single step picks out. */
function used(ingredients: string[], text: string, section?: string): string[] {
  const [found] = matchStepIngredients(ingredients, [{ text, section }]);
  return ingredients.filter((_, i) => found.has(i));
}

describe('matchStepIngredients', () => {
  it('finds ingredients through amounts, plurals and preparation', () => {
    const lines = ['1 medium onion, thinly sliced', '2 to 3 cloves garlic, minced', '1/2 cup packed basil leaves', '2 large carrots', '6 eggs'];
    expect(used(lines, 'Soften the onions and garlic, then add basil.')).toEqual([lines[0], lines[1], lines[2]]);
    expect(used(lines, 'Break an egg into the pan.')).toEqual([lines[4]]);
  });

  it('tells oils apart, and takes plain oil as the everyday one', () => {
    const lines = ['2 tablespoons vegetable oil', '1 tablespoon toasted sesame oil', '1 tablespoon sesame seeds'];
    expect(used(lines, 'Pour oil into a pan.')).toEqual([lines[0]]);
    expect(used(lines, 'Drizzle with sesame oil.')).toEqual([lines[1]]);
    expect(used(lines, 'Sprinkle with sesame seeds.')).toEqual([lines[2]]);
    expect(used(lines.slice(1), 'Add 1 tablespoon neutral oil.')).toEqual([]);
  });

  it('keeps the peppers apart', () => {
    const lines = ['Salt and black pepper', '1/2 teaspoon red pepper flakes', '1 red bell pepper'];
    expect(used(lines, 'Season with salt and pepper.')).toEqual([lines[0]]);
    expect(used(lines, 'Add the red-pepper flakes.')).toEqual([lines[1]]);
    expect(used(lines, 'Add the red pepper.')).toEqual([lines[2]]);
  });

  it('does not take tomato paste for tomatoes, or a sauce being made for soy sauce', () => {
    const lines = ['2 tablespoons tomato paste', '1 can whole tomatoes', '1 tablespoon soy sauce'];
    expect(used(lines, 'Stir in the tomato paste.')).toEqual([lines[0]]);
    expect(used(lines, 'Add the tomatoes to the sauce.')).toEqual([lines[1]]);
  });

  it('leaves out a mixture made earlier', () => {
    const lines = ['3 tablespoons soy sauce', '1 pound potatoes'];
    const [first, second] = matchStepIngredients(lines, [
      { text: 'Whisk the soy sauce.' }, { text: 'Add the soy sauce mixture to the potatoes.' },
    ]);
    expect([...first]).toEqual([0]);
    expect([...second]).toEqual([1]);
  });

  it('understands the spices, the pasta and all the dressing ingredients', () => {
    const lines = ['1 tsp ground cumin', '2 tsp turmeric', 'Fresh coriander', '1 pound spaghetti', 'For the dressing:', '1 lemon', '1 tsp Dijon mustard'];
    expect(used(lines, 'Stir in the spices.')).toEqual(lines.slice(0, 2));
    expect(used(lines, 'Add the pasta to the pot.')).toEqual([lines[3]]);
    expect(used(lines, 'Thin with pasta cooking water.')).toEqual([]);
    expect(used(lines, 'Blend all the dressing ingredients.')).toEqual(lines.slice(5));
  });

  it('keeps to the part of the recipe the step is for', () => {
    const lines = ['For the stew:', '2 cloves garlic', 'For the sauce:', '1 clove garlic'];
    expect(used(lines, 'Add the garlic.', 'For the sauce')).toEqual([lines[3]]);
    expect(used(lines, 'For the stew: fry the garlic.')).toEqual([lines[1]]);
    expect(used(lines, 'Add the garlic.')).toEqual([lines[1], lines[3]]);
  });

  it('reads Swedish recipes', () => {
    const lines = ['2 gula lökar', '3 dl mjölk', '800 g potatis', '2 msk smör', '1 krm salt'];
    expect(used(lines, 'Hacka löken och stek den i smöret.')).toEqual([lines[0], lines[3]]);
    expect(used(lines, 'Koka potatisen. Tillsätt mjölken och saltet.')).toEqual([lines[1], lines[2], lines[4]]);
  });

  it('copes with headings, empty recipes and nothing found', () => {
    expect(used(['For the sauce:'], 'Make the sauce.')).toEqual([]);
    expect(matchStepIngredients([], [{ text: 'Rest.' }])).toEqual([new Set()]);
    expect(matchStepIngredients(['1 egg'], [])).toEqual([]);
  });
});
