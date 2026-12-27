import { describe, expect, it } from 'vitest';
import { GROCERIES } from './groceries';
import { amountText, listText, mergeLines, parseShoppingLine, shortfall } from './parse';

const read = (line: string) => parseShoppingLine(line).map(listText);

describe('parseShoppingLine', () => {
  it.each([
    ['2 (28-ounce) cans whole peeled tomatoes, crushed', 'Canned tomatoes, 2 cans'],
    ['1 medium yellow onion, finely chopped', 'Onions, 1'],
    ['2 to 3 garlic cloves, minced', 'Garlic, 3 cloves'],
    ['Juice of 1/2 a lemon', 'Lemons, 1'],
    ['1 pound button mushrooms', 'Mushrooms, 450 g'],
    ['½ teaspoon crushed red pepper', 'Chilli flakes, 1 tsp'],
    ['1 1/2-inch knob of ginger, peeled', 'Ginger'],
    ['Up to 1/4 cup extra-virgin olive oil, divided', 'Olive oil, 4 tbsp'],
    ['Mjölk 2 l', 'Milk, 2 l'],
    ['gul lök', 'Onions'],
  ])('%s', (line, expected) => expect(read(line)).toEqual([expected]));

  it('splits two things and leaves water out', () => {
    expect(read('Kosher salt and freshly ground black pepper')).toEqual(['Salt', 'Black pepper']);
    expect(read('2 cups water')).toEqual([]);
    expect(read('   ')).toEqual([]);
  });

  it('keeps different things apart', () => {
    const keys = ['sesame oil', 'olive oil', 'coconut milk', 'milk', 'red onion', 'onion', 'red lentils', 'lentils', 'rice vinegar', 'rice']
      .map((line) => parseShoppingLine(line)[0].key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps the name of something it does not know', () => {
    expect(read('birthday candles')).toEqual(['Birthday candles']);
  });

  it('reads back everything it writes', () => {
    for (const { key, name, sv, never } of GROCERIES) {
      if (never) continue;
      for (const amounts of [{}, { '': 3 }, { g: 450 }]) {
        expect(parseShoppingLine(listText({ name, amounts })), name).toMatchObject([{ key, amounts }]);
      }
      expect(parseShoppingLine(sv).map((line) => line.key), sv).toEqual([key]);
    }
    expect(parseShoppingLine('Garlic, 5 cloves + 2 tsp')).toMatchObject([{ key: 'garlic', amounts: { clove: 5, ml: 10 } }]);
  });
});

describe('adding up', () => {
  it('adds the same thing across recipes', () => {
    const lines = mergeLines(['1 onion', '2 cloves garlic', '1 large onion, diced', '3 garlic cloves'].flatMap(parseShoppingLine));
    expect(lines.map(listText)).toEqual(['Onions, 2', 'Garlic, 5 cloves']);
  });

  it('finds what is still missing', () => {
    expect(shortfall({ '': 3 }, { '': 1 })).toEqual({ '': 2 });
    expect(shortfall({ '': 10 }, { '': 9 })).toEqual({ '': 1 });
    expect(shortfall({ '': 3 }, {})).toBeNull();
    expect(shortfall({ '': 3 }, undefined)).toEqual({ '': 3 });
    expect(shortfall({ ml: 80 }, { ml: 75 })).toBeNull();
  });

  it('writes amounts to shop by', () => {
    expect(amountText({ g: 1200 })).toBe('1.2 kg');
    expect(amountText({ ml: 250 })).toBe('2.5 dl');
    expect(amountText({ can: 1 })).toBe('1 can');
    expect(amountText({ '': 1.5 })).toBe('2');
  });
});
