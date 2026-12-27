/**
 * Fork: the app's side of Willys (lib/willys.cjs makes the calls). Matches
 * what Willys calls things to what Beacon calls them, so past orders feed the
 * usuals, and works out how many packs to put in the basket.
 */
import { callBeaconAction, getBeaconAction } from '../api/ha-rest';
import { addCalendarDays } from '../api/date-keys';
import { stem } from '../recipes/step-ingredients';
import type { DraftItem } from './draft';
import { GROCERIES, GROCERY_BY_KEY, type Grocery } from './groceries';
import { updateShopping, type OrderItem, type ShopProduct, type ShoppingOrder, type ShoppingStore } from './store';

export interface WillysProduct {
  code: string;
  name: string;
  detail: string;
  price: string;
  image?: string;
  out?: boolean;
}
export interface WillysOrder {
  number: string;
  date: string;
  items: Array<{ code: string; name: string; detail: string; qty: number }>;
}
export interface WillysStatus { saved: boolean; refused: boolean }

const act = (body: Record<string, unknown>) => callBeaconAction('/beacon-action/willys', body);
export const willysStatus = () => getBeaconAction('/beacon-action/willys') as Promise<WillysStatus>;
export const willysLogin = (username: string, password: string) => act({ op: 'login', username, password }) as Promise<{ checked: boolean }>;
export const willysForget = () => act({ op: 'forget' });
export const willysSearch = async (q: string) => ((await act({ op: 'search', q })) as { products: WillysProduct[] }).products;
export const willysBasket = (items: Array<{ code: string; qty: number }>) => (
  act({ op: 'basket', items }) as Promise<{ inBasket: string[]; missing: string[]; total: string }>
);

/** Words that make it something else: "Tomat Soppa" isn't tomatoes. */
const OTHER = /^(?:soppa|sås|chips|choklad|läsk|glass|juice|saft|dryck|godis|kaka|kakor|pudding|kryddmix|smak|smaksatt|dressing|marinad|barnmat|puré|schampo|tvål)$/;
/** Words that don't: how it's grown, cut or sold. */
const PLAIN = /^(?:eko|ekologisk|ekologiska|krav|kravmärkt|kravmärkta|klass|färsk|färska|svensk|svenska|sverige|normalsaltat|osaltat|extrasaltat|naturell|naturella|stor|stora|liten|små|large|medium|frigående|inomhus|utomhus|kvist|lösvikt|påse|pack|st|i|på|och|från)$/;

/**
 * "Ägg Frigående Inomhus 15p" → Eggs. The grocery's name has to start the
 * product's name, or be all of it bar plain words; anything else stays its own thing.
 */
export function groceryForProduct(name: string): Grocery | null {
  const words = name.toLowerCase().normalize('NFC').replace(/\d[\d.,]*\s*(?:%|\p{L}+)?/gu, ' ').match(/\p{L}+/gu) ?? [];
  if (words.some((w) => OTHER.test(w))) return null;
  const stems = words.map((w) => stem(w, false));
  let best: { grocery: Grocery; length: number } | null = null;
  for (const grocery of GROCERIES) {
    if (grocery.never) continue;
    for (const form of grocery.forms) {
      const want = (form.match(/\p{L}+/gu) ?? []).map((w) => stem(w, false));
      if (want.length === 0 || (best && want.length <= best.length)) continue;
      const at = stems.findIndex((_, i) => want.every((w, j) => stems[i + j] === w));
      if (at < 0) continue;
      const rest = words.filter((_, i) => i < at || i >= at + want.length);
      if (at === 0 || rest.every((w) => PLAIN.test(w))) best = { grocery, length: want.length };
    }
  }
  return best?.grocery ?? null;
}

/** "Äpple Påse", "Morötter 1kg". A lone lemon is sold by weight too: "Ca 120g". */
function isBag(text: string): boolean {
  if (/(?:påse|nät|tråg)\b/i.test(text)) return true;
  const weight = text.match(/(\d+(?:[.,]\d+)?)\s*(kg|g)\b/i);
  return !!weight && !/\bca\b/i.test(text) && Number(weight[1].replace(',', '.')) * (weight[2].toLowerCase() === 'kg' ? 1000 : 1) >= 400;
}

/** What Beacon remembers about a product: its code, and how it's packed. */
export function productFromWillys({ code, name, detail }: { code: string; name: string; detail: string }): ShopProduct {
  const text = `${name} ${detail}`;
  const pack = Number(text.match(/(?:^|[^\d.,])(\d{1,3})\s*-?\s*(?:p|pack|st)\b/i)?.[1]);
  return {
    name,
    code,
    ...(pack > 1 ? { pack } : {}),
    ...(!(pack > 1) && code.endsWith('_ST') && isBag(text) ? { bag: true } : {}),
  };
}

function orderItem(row: WillysOrder['items'][number], store: ShoppingStore): OrderItem {
  const product = productFromWillys(row);
  const taught = Object.entries(store.products).find(([, p]) => p.code === row.code)?.[0];
  const grocery = taught ? GROCERY_BY_KEY.get(taught) : groceryForProduct(row.name);
  const key = taught ?? grocery?.key ?? row.name.toLowerCase();
  // Pieces when the pack says how many, or it's weighed at the till.
  const loose = !!grocery?.loose && !product.bag;
  return {
    key, name: grocery?.name ?? row.name, product, qty: row.qty * (loose ? product.pack ?? 1 : 1), ...(loose ? { loose: true } : {}),
  };
}

/** How many of the product cover what the draft wants. */
export function basketQty(item: Pick<DraftItem, 'count' | 'product'>): number {
  const { count, product } = item;
  if (!count) return 1;
  if (!count.loose) return count.n;
  if (product?.bag) return 1;
  return Math.max(1, Math.ceil(count.n / (product?.pack ?? 1)));
}

/** An "Order placed" from the draft, or things ticked off, that this delivery is the real record of. */
function supersede(orders: ShoppingOrder[], real: ShoppingOrder): ShoppingOrder[] {
  const from = addCalendarDays(real.date, -4);
  const to = addCalendarDays(real.date, 1);
  const bought = new Set(real.items.map((item) => item.key));
  return orders.flatMap((order) => {
    if (order.number || order.date < from || order.date > to) return [order];
    if (order.ticked) {
      const items = order.items.filter((item) => !bought.has(item.key));
      return items.length > 0 ? [{ ...order, items }] : [];
    }
    return order.items.filter((item) => bought.has(item.key)).length * 2 >= order.items.length ? [] : [order];
  });
}

/** Adds Willys orders to what's been bought. Each is counted once. */
export function addWillysOrders(store: ShoppingStore, found: WillysOrder[], ignored: string[], today: string): ShoppingStore {
  const read = new Set([...store.willys.orders, ...store.orders.flatMap((o) => o.number ?? [])]);
  let { orders } = store;
  const products = { ...store.products };
  // Newest first, so the product remembered is the one bought last.
  for (const order of [...found].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    // Not delivered yet, so it can still change.
    if (read.has(order.number) || order.date > today) continue;
    read.add(order.number);
    const real: ShoppingOrder = { date: order.date, number: order.number, items: order.items.map((row) => orderItem(row, { ...store, products })) };
    orders = [...supersede(orders, real), real];
    for (const item of real.items) if (item.product && !products[item.key]) products[item.key] = item.product;
  }
  return { ...store, orders, products, willys: { orders: [...new Set([...read, ...ignored])], asked: today } };
}

/** Fetch what's new. Returns how many orders were added. */
export async function importWillysOrders(store: ShoppingStore, today: string): Promise<number> {
  let known = store.willys.orders;
  let added = 0;
  for (let round = 0; round < 10; round += 1) {
    const { orders, ignored, more } = await act({ op: 'orders', known }) as { orders: WillysOrder[]; ignored: string[]; more: boolean };
    await updateShopping((stored) => {
      added += orders.filter((o) => o.date <= today && !stored.willys.orders.includes(o.number)).length;
      return addWillysOrders(stored, orders, ignored, today);
    });
    known = [...new Set([...known, ...ignored, ...orders.map((o) => o.number)])];
    if (!more) break;
  }
  return added;
}
