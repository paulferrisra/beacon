import { describe, expect, it } from 'vitest';
import { parseRecipeText } from './text-parse';

describe('parseRecipeText (fork)', () => {
  it('reads an English recipe copied from a page', () => {
    const draft = parseRecipeText(`Lemony White Bean Soup
Yield: 4 servings
Ingredients
• 2 tbsp olive oil
• 1 onion, chopped
Preparation
Step 1
Heat the oil.
Step 2
Add the onion and cook 5 minutes.
Cooking Notes
Nice with bread.`);
    expect(draft).toEqual({
      name: 'Lemony White Bean Soup',
      servings: 'Yield: 4',
      ingredients: ['2 tbsp olive oil', '1 onion, chopped'],
      steps: [{ text: 'Heat the oil.' }, { text: 'Add the onion and cook 5 minutes.' }],
    });
  });

  it('reads a Swedish recipe', () => {
    const draft = parseRecipeText(`Köttbullar
4 portioner
45 min
Ingredienser
500 g blandfärs
1 ägg
Gör så här
1. Blanda allt.
2. Stek bullarna.`);
    expect(draft?.name).toBe('Köttbullar');
    expect(draft?.servings).toBe('4 portioner');
    expect(draft?.totalMinutes).toBe(45);
    expect(draft?.ingredients).toEqual(['500 g blandfärs', '1 ägg']);
    expect(draft?.steps.map((s) => s.text)).toEqual(['Blanda allt.', 'Stek bullarna.']);
  });

  it('gives up without headings', () => {
    expect(parseRecipeText('Just some text\nwith no\nrecipe shape')).toBeNull();
  });
});
