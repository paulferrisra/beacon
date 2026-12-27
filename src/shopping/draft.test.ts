import { describe, expect, it } from 'vitest';
import { addCalendarDays } from '../api/date-keys';
import { buildDraft, countOf, dinnerNeeds, missingFrom, productFromInput, productIdeas, usualsOf, type DraftDinner } from './draft';
import { listText, parseShoppingLine } from './parse';
import { currentStore, shoppingStoreOf, type ShoppingStore } from './store';

const TODAY = '2027-03-10';
const ago = (days: number) => addCalendarDays(TODAY, -days);
const bought = (key: string, ...days: number[]) => days.map((d) => ({ date: ago(d), items: [{ key, name: key }] }));
const store = (part: Partial<ShoppingStore> = {}) => shoppingStoreOf(part);
const soup: DraftDinner = { date: addCalendarDays(TODAY, 1), name: 'Soup', ingredients: ['1 onion', '2 cans tomatoes', '1 tsp salt'] };
const curry: DraftDinner = { date: addCalendarDays(TODAY, 2), name: 'Curry', ingredients: ['1 onion, sliced', '4 cloves garlic'] };
const draftOf = (part: Partial<Parameters<typeof buildDraft>[0]>) =>
  new Map(buildDraft({ list: [], dinners: [], store: store(), today: TODAY, ...part }).map((item) => [item.key, item]));

describe('shop for the week', () => {
  it('adds up two recipes, and a second tap adds nothing', () => {
    const needs = dinnerNeeds([soup, curry]);
    const first = missingFrom(needs, []).map(listText);
    expect(first).toEqual(['Onions, 2', 'Canned tomatoes, 2 cans', 'Salt, 1 tsp', 'Garlic, 4 cloves']);
    expect(missingFrom(needs, first)).toEqual([]);
  });

  it('a second tap adds nothing whatever the amounts', () => {
    for (let ml = 5; ml < 4000; ml += 7) {
      const needs = dinnerNeeds([{ ...soup, ingredients: [`${ml} ml milk`, `${ml} g flour`] }]);
      expect(missingFrom(needs, missingFrom(needs, []).map(listText)), String(ml)).toEqual([]);
    }
  });

  it('keeps one week\'s onion apart from the next week\'s', () => {
    const thisWeek = dinnerNeeds([soup]);
    const nextWeek = dinnerNeeds([curry]);
    const list = missingFrom(thisWeek, []).map(listText);
    const added = missingFrom(nextWeek, list, thisWeek).map(listText);
    expect(added).toEqual(['Onions, 1', 'Garlic, 4 cloves']);
    expect(missingFrom(nextWeek, [...list, ...added], thisWeek)).toEqual([]);
    expect(missingFrom(thisWeek, [...list, ...added], nextWeek)).toEqual([]);
    // This week's shop is done and ticked off.
    expect(missingFrom(nextWeek, [], thisWeek).map(listText)).toEqual(['Onions, 1', 'Garlic, 4 cloves']);
  });

  it('adds only the rest when some is on the list', () => {
    expect(missingFrom(dinnerNeeds([soup, curry]), ['onion 1', 'garlic', 'salt', 'krossade tomater']).map(listText)).toEqual(['Onions, 1']);
  });
});

describe('buildDraft', () => {
  it('joins the list and the dinners without counting twice', () => {
    const draft = draftOf({ list: [{ uid: 'a', summary: 'Onions, 2' }], dinners: [soup, curry] });
    expect(draft.get('onions')).toMatchObject({ side: 'buy', amounts: { '': 2 }, uids: ['a'] });
    expect(draft.get('onions')!.reasons.map((r) => r.type)).toEqual(['list', 'dinner', 'dinner']);
    expect(draft.get('salt')).toMatchObject({ side: 'maybe' });
  });

  it('keeps pantry things you wrote down in Buy', () => {
    const list = [{ uid: 'a', summary: 'Salt' }];
    expect(draftOf({ list, dinners: [soup] }).get('salt')!.side).toBe('buy');
    expect(draftOf({ list, dinners: [soup], store: store({ fromDinners: { salt: ago(1) } }) }).get('salt')).toMatchObject({ side: 'maybe', uids: ['a'] });
  });

  it('leaves out dinners before today and after the week', () => {
    expect(draftOf({ dinners: [{ ...soup, date: ago(1) }, { ...curry, date: addCalendarDays(TODAY, 7) }] }).size).toBe(0);
  });

  it('thinks you still have what you just bought', () => {
    expect(draftOf({ dinners: [curry], store: store({ orders: bought('garlic', 3) }) }).get('garlic')!.side).toBe('maybe');
    expect(draftOf({ dinners: [curry], store: store({ orders: bought('garlic', 9) }) }).get('garlic')!.side).toBe('buy');
  });

  it('adds usual things when due, not before, and not once you stop buying them', () => {
    expect(draftOf({ store: store({ orders: bought('milk', 21, 14, 7) }) }).get('milk')).toMatchObject({ side: 'buy', reasons: [{ type: 'usual', every: 7 }] });
    expect(draftOf({ store: store({ orders: bought('milk', 16, 9, 2) }) }).has('milk')).toBe(false);
    expect(draftOf({ store: store({ orders: bought('milk', 80, 73, 66) }) }).has('milk')).toBe(false);
    expect(draftOf({ store: store({ orders: bought('milk', 14, 7) }) }).has('milk')).toBe(false);
  });

  it('counts two shops in a day once', () => {
    expect(usualsOf(store({ orders: bought('milk', 14, 14, 7, 7) }), TODAY).get('milk')!.lasts).toBeNull();
  });

  it('keeps a Buy tap for two days', () => {
    const tapped = (date: string) => currentStore(store({ choices: { salt: { to: 'buy', date } } }), TODAY);
    expect(draftOf({ dinners: [soup], store: tapped(ago(1)) }).get('salt')!.side).toBe('buy');
    expect(draftOf({ dinners: [soup], store: tapped(ago(2)) }).get('salt')!.side).toBe('maybe');
  });

  it('keeps a Have for a week, or half of what a lot lasts', () => {
    const said = (date: string, orders = store().orders) => currentStore(store({ orders, choices: { onions: { to: 'have', date, uids: [] }, milk: { to: 'have', date, uids: [] } } }), TODAY);
    expect(draftOf({ dinners: [soup], store: said(ago(6)) }).get('onions')).toMatchObject({ side: 'have', suggested: 'buy' });
    expect(draftOf({ dinners: [soup], store: said(ago(7)) }).get('onions')!.side).toBe('buy');
    const milk = bought('milk', 24, 16, 8);
    expect(draftOf({ store: said(ago(3), milk) }).get('milk')!.side).toBe('have');
    expect(draftOf({ store: said(ago(4), milk) }).get('milk')!.side).toBe('buy');
  });

  it('wants it again once it is written down again', () => {
    const said = store({ choices: { salt: { to: 'have', date: TODAY, uids: ['old'] } } });
    expect(draftOf({ list: [{ uid: 'old', summary: 'Salt' }], store: said }).get('salt')!.side).toBe('have');
    expect(draftOf({ list: [{ uid: 'new', summary: 'Salt' }], store: said }).get('salt')!.side).toBe('buy');
  });

  it('keeps list items it cannot read', () => {
    expect(draftOf({ list: [{ uid: 'c', summary: '🎂' }] }).get('🎂')).toMatchObject({ side: 'buy', uids: ['c'] });
  });
});

describe('how many', () => {
  const lots = (key: string, ...rows: Array<[number, number?]>) => rows.map(([d, qty]) => ({ date: ago(d), items: [{ key, name: key, ...(qty ? { qty } : {}) }] }));
  const usual = (key: string, ...rows: Array<[number, number?]>) => usualsOf(store({ orders: lots(key, ...rows) }), TODAY).get(key)!;

  it('expects twice as much to last twice as long', () => {
    expect(usual('milk', [28, 1], [21, 1], [14, 1], [7, 1])).toMatchObject({ lasts: 7, ago: 7 });
    expect(usual('milk', [28, 1], [21, 1], [14, 1], [7, 2])).toMatchObject({ lasts: 14, last: { n: 2, loose: false } });
    // The double lot in the middle explains the long gap.
    expect(usual('milk', [35, 1], [28, 2], [14, 1], [7, 1])).toMatchObject({ lasts: 7 });
    expect(draftOf({ store: store({ orders: lots('milk', [28, 1], [21, 1], [14, 1], [7, 2]) }) }).has('milk')).toBe(false);
  });

  it('takes a shop with no number as the usual amount', () => {
    expect(usual('milk', [21, 2], [14], [7, 2])).toMatchObject({ lasts: 7 });
  });

  it('adds up two shops on one day', () => {
    expect(usual('milk', [28, 1], [21, 1], [14, 1], [7, 1], [7, 1])).toMatchObject({ lasts: 14 });
  });

  it('buys more when there is not enough left for dinner', () => {
    const onions = (qty: number) => store({ orders: [{ date: ago(2), items: [{ key: 'onions', name: 'Onions', qty, loose: true }] }] });
    expect(draftOf({ dinners: [soup, curry], store: onions(2) }).get('onions')!.side).toBe('maybe');
    expect(draftOf({ dinners: [soup, curry], store: onions(1) }).get('onions')!.side).toBe('buy');
  });

  it('counts pieces for loose things and packs for the rest', () => {
    const count = (line: string, written = true) => countOf(parseShoppingLine(line)[0], written);
    expect(count('Eggs, 6')).toEqual({ n: 6, loose: true });
    expect(count('Garlic, 12 cloves')).toEqual({ n: 2, loose: true });
    expect(count('Milk, 2')).toEqual({ n: 2, loose: false });
    expect(count('2 bay leaves', false)).toBeUndefined();
    expect(count('2 cans chickpeas', false)).toEqual({ n: 2, loose: false });
    expect(count('Milk')).toBeUndefined();
  });

  it('suggests how many: set by hand, then written, then needed or usual', () => {
    const orders = [21, 14, 7].map((d) => ({ date: ago(d), items: [{ key: 'milk', name: 'Milk', qty: 2 }, { key: 'onions', name: 'Onions', qty: 6, loose: true }] }));
    const counted = (part: Parameters<typeof draftOf>[0], key: string) => draftOf(part).get(key)!.count?.n;
    expect(counted({ store: store({ orders }) }, 'milk')).toBe(2);
    expect(counted({ store: store({ orders }), dinners: [soup] }, 'onions')).toBe(6);
    expect(counted({ store: store({ orders }), list: [{ uid: 'a', summary: 'Milk, 1' }] }, 'milk')).toBe(1);
    expect(counted({ store: store({ orders, counts: { milk: { n: 4, date: TODAY } } }) }, 'milk')).toBe(4);
    expect(counted({ list: [{ uid: 'a', summary: 'Penne, 450 g' }] }, 'penne')).toBe(1);
    expect(counted({ list: [{ uid: 'a', summary: 'Bananas' }] }, 'bananas')).toBeUndefined();
  });
});

describe('products', () => {
  it('reads a link, a code and a name', () => {
    expect(productFromInput('https://www.example.com/produkt/Mellanmjolk-1-5-101233933_ST')).toEqual({ name: 'Mellanmjolk 1 5', code: '101233933_ST' });
    expect(productFromInput('Mjölk 101233933_ST')).toEqual({ name: 'Mjölk', code: '101233933_ST' });
    expect(productFromInput('Mjölk')).toEqual({ name: 'Mjölk' });
    expect(productFromInput('https://www.example.com/cart')).toBeNull();
    expect(productFromInput(' ')).toBeNull();
  });

  it('offers what was bought before', () => {
    const orders = [
      { date: ago(9), items: [{ key: 'milk', name: 'Milk', product: { name: 'Mellanmjölk 1 l' } }, { key: 'soap', name: 'Soap', product: { name: 'Tvål' } }] },
    ];
    expect(productIdeas({ key: 'milk', name: 'Milk', sv: 'Mjölk' }, store({ orders }))).toEqual([{ name: 'Mellanmjölk 1 l' }]);
  });
});

it('reads a damaged store as an empty one', () => {
  for (const raw of [null, 'x', [], { orders: 'x', products: [1], choices: { a: null }, fromDinners: { a: 4 } }, { orders: [{ date: 'x', items: [] }, null] }]) {
    expect(shoppingStoreOf(raw)).toEqual({ schema_version: 1, orders: [], products: {}, choices: {}, counts: {}, fromDinners: {}, shoppedDays: [], ticked: null, settled: {}, willys: { orders: [], asked: '' } });
  }
});
