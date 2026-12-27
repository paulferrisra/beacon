import { describe, expect, it } from 'vitest';
import { shoppingStoreOf } from './store';
import { addWillysOrders, basketQty, groceryForProduct, productFromWillys, type WillysOrder } from './willys';

const milk = { code: '101233933_ST', name: 'Mellanmjölk 1,5%', detail: 'GARANT, 1,5l', qty: 2 };
const eggs = { code: '101205823_ST', name: 'Ägg Frigående Inomhus 15p', detail: 'GARANT, 15p', qty: 1 };
const bananas = { code: '100126409_KG', name: 'Banan Eko Klass 1', detail: 'Colombia, ca 180g', qty: 6 };
const order = (number: string, date: string, items = [milk, eggs, bananas]): WillysOrder => ({ number, date, items });

describe('Willys products', () => {
  it.each([
    ['Mellanmjölk 1,5%', 'milk'], ['Ägg Frigående Inomhus 15p', 'eggs'], ['Banan Eko Klass 1', 'bananas'], ['Vispgrädde 36%', 'cream'],
    ['Smör Normalsaltat', 'butter'], ['Ekologisk Mjölk 3%', 'milk'], ['Diskmedel Citron', 'washing-up liquid'],
  ])('%s is %s', (name, key) => expect(groceryForProduct(name)?.key).toBe(key));

  it.each(['Tomatsoppa', 'Tomat Soppa', 'Mjölk Choklad', 'Kattmat Kyckling', 'Tandkräm'])('%s stays its own thing', (name) => {
    expect(groceryForProduct(name)).toBeNull();
  });

  it('buys enough packs', () => {
    const qty = (n: number, loose: boolean, product: { code: string; name: string; detail: string }) => basketQty({ count: { n, loose }, product: productFromWillys(product) });
    expect(qty(6, true, eggs)).toBe(1);
    expect(qty(20, true, eggs)).toBe(2);
    expect(qty(4, true, bananas)).toBe(4);
    expect(qty(5, true, { code: '100000001_ST', name: 'Äpple Royal Gala Påse', detail: 'Klass 1, 1kg' })).toBe(1);
    expect(qty(3, true, { code: '100000002_ST', name: 'Citron Klass 1', detail: 'Ca 120g' })).toBe(3);
    expect(qty(2, false, milk)).toBe(2);
    expect(basketQty({ product: productFromWillys(milk) })).toBe(1);
  });
});

describe('Willys orders', () => {
  it('count once, with pieces and packs told apart', () => {
    const once = addWillysOrders(shoppingStoreOf(null), [order('1', '2027-03-01')], ['9'], '2027-03-10');
    expect(once.orders[0].items.map(({ key, qty, loose }) => [key, qty, loose ?? false])).toEqual([['milk', 2, false], ['eggs', 15, true], ['bananas', 6, true]]);
    expect(once.products.milk.code).toBe(milk.code);
    const stored = shoppingStoreOf(JSON.parse(JSON.stringify(once)));
    expect(stored).toEqual(once);
    expect(addWillysOrders(stored, [order('1', '2027-03-01')], [], '2027-03-11').orders).toHaveLength(1);
    expect(stored.willys).toEqual({ orders: ['1', '9'], asked: '2027-03-10' });
  });

  it('wait until delivery, then replace what the draft and the ticks guessed', () => {
    const store = shoppingStoreOf({ orders: [
      { date: '2027-02-01', items: [{ key: 'milk', name: 'Milk' }] },
      { date: '2027-03-06', items: [{ key: 'milk', name: 'Milk', qty: 2 }, { key: 'eggs', name: 'Eggs' }] },
      { date: '2027-03-08', ticked: true, items: [{ key: 'milk', name: 'Milk' }, { key: 'stamps', name: 'Stamps' }] },
    ] });
    expect(addWillysOrders(store, [order('2', '2027-03-08')], [], '2027-03-07').orders).toHaveLength(3);
    const after = addWillysOrders(store, [order('2', '2027-03-08')], [], '2027-03-08');
    expect(after.orders.map((o) => [o.date, o.items.map((i) => i.key)])).toEqual([
      ['2027-02-01', ['milk']], ['2027-03-08', ['stamps']], ['2027-03-08', ['milk', 'eggs', 'bananas']],
    ]);
  });

  it('keep the product and the item someone chose', () => {
    const store = shoppingStoreOf({ products: { 'oat milk': { name: 'x', code: milk.code }, eggs: { name: 'Other eggs', code: '100000009_ST' } } });
    const after = addWillysOrders(store, [order('3', '2027-03-01')], [], '2027-03-08');
    expect(after.orders[0].items[0].key).toBe('oat milk');
    expect(after.products.eggs.name).toBe('Other eggs');
  });
});
