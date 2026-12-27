import { describe, expect, it } from 'vitest';
import { countTicks } from './ticks';
import { shoppingStoreOf, type ShoppingStore } from './store';

const LIST = 'todo.shopping';
const at = (time: string) => new Date(`2027-03-10T${time}:00`);
const item = (uid: string, summary: string, done: boolean, doneAt?: string) => ({ uid, summary, done, ...(doneAt ? { doneAt } : {}) });
const seen = (part: Partial<ShoppingStore> = {}, uids: string[] = []) => shoppingStoreOf({ ticked: { listId: LIST, uids }, ...part });
const bought = (store: ShoppingStore) => store.orders.map((order) => [order.date, ...order.items.map((i) => `${i.key} ${i.qty ?? '?'}`)]);

describe('countTicks', () => {
  it('learns what is already ticked without counting it', () => {
    const store = countTicks(shoppingStoreOf(null), LIST, [item('a', 'Milk', true)], at('10:00'));
    expect(store.orders).toEqual([]);
    expect(countTicks(store, LIST, [item('a', 'Milk', true)], at('10:02'))).toBe(store);
  });

  it('counts new ticks once, with how many', () => {
    const items = [item('a', 'Milk, 2', true), item('b', 'Eggs', true), item('c', 'Rice', false)];
    const store = countTicks(seen(), LIST, items, at('10:00'));
    expect(bought(store)).toEqual([['2027-03-10', 'milk 2', 'eggs ?']]);
    expect(countTicks(store, LIST, items, at('10:02'))).toBe(store);
    const later = countTicks(store, LIST, [...items.slice(0, 2), item('c', 'Rice', true)], at('11:00'));
    expect(bought(later)).toEqual([['2027-03-10', 'milk 2', 'eggs ?', 'rice ?']]);
  });

  it('takes back a slip, but not a list being used again', () => {
    const store = countTicks(seen(), LIST, [item('a', 'Milk', true)], at('10:00'));
    expect(countTicks(store, LIST, [item('a', 'Milk', false)], at('10:05')).orders).toEqual([]);
    const again = countTicks(store, LIST, [item('a', 'Milk', false)], at('18:00'));
    expect(again.orders).toHaveLength(1);
    expect(bought(countTicks(again, LIST, [item('a', 'Milk', true)], at('19:00')))).toEqual([['2027-03-10', 'milk ?', 'milk ?']]);
  });

  it('leaves out what the draft ticked off itself', () => {
    const store = countTicks(seen({ settled: { a: '2027-03-10' } }), LIST, [item('a', 'Milk', true)], at('10:00'));
    expect(store.orders).toEqual([]);
    expect(store.settled).toEqual({});
    expect(countTicks(store, LIST, [item('a', 'Milk', true)], at('10:02'))).toBe(store);
  });

  it('uses the day it was ticked when the list keeps that', () => {
    const store = countTicks(seen(), LIST, [item('a', 'Milk', true, new Date('2027-03-08T09:00:00').toISOString())], at('10:00'));
    expect(store.orders[0].date).toBe('2027-03-08');
  });

  it('starts over when the shopping list changes, and clears a Have once bought', () => {
    expect(countTicks(seen(), 'todo.other', [item('a', 'Milk', true)], at('10:00')).orders).toEqual([]);
    const said = seen({ choices: { milk: { to: 'have', date: '2027-03-09' } } });
    expect(countTicks(said, LIST, [item('a', 'Milk', true)], at('10:00')).choices).toEqual({});
  });
});
