/**
 * Fork: what the shopping draft remembers, under fork_shopping: past shops
 * (for "usual – about every 6 days"), which product each item is in the shop,
 * today's taps on the draft, and which list items came from the dinner plan.
 */
import { loadData, saveData } from '../api/beacon-store';
import { addCalendarDays } from '../api/date-keys';

export const SHOPPING_KEY = 'fork_shopping';
const MAX_ORDERS = 150;
/** Taps on the draft last this long, so an abandoned draft doesn't linger. */
const TAP_DAYS = 2;
/** The longest a Have can last; how long each one does is up to the draft. */
export const MAX_HAVE_DAYS = 14;
const SETTLED_DAYS = 30;
const FROM_DINNERS_DAYS = 10;

export interface ShopProduct {
  name: string;
  /** The shop's own code, e.g. 101233933_ST. */
  code?: string;
  /** Pieces in a pack: 15 eggs. */
  pack?: number;
  /** Sold as one bag, whatever's in it: a 1 kg bag of apples. */
  bag?: boolean;
}

export interface OrderItem {
  key: string;
  name: string;
  product?: ShopProduct;
  /** How many were bought. Left out when nobody said. */
  qty?: number;
  /** qty counts pieces (6 eggs), not packs. */
  loose?: boolean;
  /** Ticked off the list rather than ordered: which item, and when. */
  uid?: string;
  at?: number;
}

export interface ShoppingOrder {
  /** YYYY-MM-DD */
  date: string;
  items: OrderItem[];
  /** Ticked off the shopping list that day, not an order placed from the draft. */
  ticked?: boolean;
  /** Willys' own order number. */
  number?: string;
}

export type Side = 'buy' | 'have';

export interface ShoppingStore {
  schema_version: 1;
  orders: ShoppingOrder[];
  /** Item key → the product you buy. */
  products: Record<string, ShopProduct>;
  /** What people tapped. A Have knows the list items it was about: write it down again and it's wanted again. */
  choices: Record<string, { to: Side; date: string; uids?: string[] }>;
  /** How many to buy, where someone changed it. */
  counts: Record<string, { n: number; date: string }>;
  /** Item key → the day Shop for the week put it on the list. */
  fromDinners: Record<string, string>;
  /** Dinner days already shopped for, so another week's onion isn't taken for this week's. */
  shoppedDays: string[];
  /** What was ticked on the shopping list when Beacon last looked. */
  ticked: { listId: string; uids: string[] } | null;
  /** List items the draft ticks off itself, so they aren't counted as bought again. */
  settled: Record<string, string>;
  /** Willys orders already read, and the day Beacon last asked. */
  willys: { orders: string[]; asked: string };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const PRODUCT_CODE = /\b\d{6,12}_(?:ST|KG)\b/;

const isDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value);
const isCount = (value: unknown): value is number => typeof value === 'number' && value > 0 && value < 1000;
const strings = (value: unknown[]) => value.filter((v): v is string => typeof v === 'string');

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function productOf(value: unknown): ShopProduct | undefined {
  const row = record(value);
  const name = text(row.name, 200);
  if (!name) return undefined;
  const code = text(row.code, 20);
  return {
    name,
    ...(PRODUCT_CODE.test(code) ? { code } : {}),
    ...(isCount(row.pack) ? { pack: row.pack } : {}),
    ...(row.bag === true ? { bag: true } : {}),
  };
}

/** Whatever is stored → a clean store. Never throws. */
export function shoppingStoreOf(raw: unknown): ShoppingStore {
  const row = record(raw);
  const orders = (Array.isArray(row.orders) ? row.orders : []).flatMap((entry): ShoppingOrder[] => {
    const order = record(entry);
    const items = (Array.isArray(order.items) ? order.items : []).flatMap((it): OrderItem[] => {
      const item = record(it);
      const key = text(item.key, 200);
      const product = productOf(item.product);
      const uid = text(item.uid, 300);
      return key ? [{
        key,
        name: text(item.name, 200) || key,
        ...(product ? { product } : {}),
        ...(isCount(item.qty) ? { qty: item.qty } : {}),
        ...(item.loose === true ? { loose: true } : {}),
        ...(uid ? { uid } : {}),
        ...(typeof item.at === 'number' && Number.isFinite(item.at) ? { at: item.at } : {}),
      }] : [];
    });
    const number = text(order.number, 40);
    return isDay(order.date) && items.length > 0
      ? [{ date: order.date, items, ...(order.ticked === true ? { ticked: true } : {}), ...(number ? { number } : {}) }]
      : [];
  });
  const products: ShoppingStore['products'] = {};
  for (const [key, value] of Object.entries(record(row.products))) {
    const product = productOf(value);
    if (product) products[key] = product;
  }
  const choices: ShoppingStore['choices'] = {};
  for (const [key, value] of Object.entries(record(row.choices))) {
    const { to, date, uids } = record(value);
    if ((to === 'buy' || to === 'have') && isDay(date)) choices[key] = { to, date, ...(Array.isArray(uids) ? { uids: strings(uids) } : {}) };
  }
  const counts: ShoppingStore['counts'] = {};
  for (const [key, value] of Object.entries(record(row.counts))) {
    const { n, date } = record(value);
    if (isCount(n) && isDay(date)) counts[key] = { n, date };
  }
  const settled: ShoppingStore['settled'] = {};
  for (const [uid, date] of Object.entries(record(row.settled))) if (isDay(date)) settled[uid] = date;
  const seen = record(row.ticked);
  const ticked = typeof seen.listId === 'string' && Array.isArray(seen.uids) ? { listId: seen.listId, uids: strings(seen.uids) } : null;
  const fromDinners: ShoppingStore['fromDinners'] = {};
  for (const [key, date] of Object.entries(record(row.fromDinners))) {
    if (typeof date === 'string' && DAY.test(date)) fromDinners[key] = date;
  }
  const shop = record(row.willys);
  const willys = {
    orders: strings(Array.isArray(shop.orders) ? shop.orders : []).slice(-1000),
    asked: isDay(shop.asked) ? shop.asked : '',
  };
  const shoppedDays = (Array.isArray(row.shoppedDays) ? row.shoppedDays : []).filter((date): date is string => typeof date === 'string' && DAY.test(date));
  return { schema_version: 1, orders: orders.sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-MAX_ORDERS), products, choices, counts, fromDinners, shoppedDays, ticked, settled, willys };
}

/** Drops taps and dinner notes that have run out. */
export function currentStore(store: ShoppingStore, today: string): ShoppingStore {
  const since = (days: number) => addCalendarDays(today, -days);
  return {
    ...store,
    choices: Object.fromEntries(Object.entries(store.choices).filter(([, c]) => c.date > since(c.to === 'have' ? MAX_HAVE_DAYS : TAP_DAYS))),
    counts: Object.fromEntries(Object.entries(store.counts).filter(([, c]) => c.date > since(TAP_DAYS))),
    settled: Object.fromEntries(Object.entries(store.settled).filter(([, date]) => date > since(SETTLED_DAYS))),
    fromDinners: Object.fromEntries(Object.entries(store.fromDinners).filter(([, date]) => date > since(FROM_DINNERS_DAYS))),
    shoppedDays: [...new Set(store.shoppedDays)].filter((date) => date >= today).sort(),
  };
}

let queue: Promise<unknown> = Promise.resolve();

export async function readShopping(): Promise<ShoppingStore> {
  await queue;
  return shoppingStoreOf(await loadData<unknown>(SHOPPING_KEY, null));
}

/** Changes the stored copy, one write at a time, so the kitchen and a phone don't overwrite each other. */
export function updateShopping(change: (store: ShoppingStore) => ShoppingStore): Promise<ShoppingStore> {
  const run = queue.then(async () => {
    const next = change(shoppingStoreOf(await loadData<unknown>(SHOPPING_KEY, null)));
    await saveData(SHOPPING_KEY, next, { awaitServer: true });
    return next;
  });
  queue = run.catch(() => {});
  return run;
}
