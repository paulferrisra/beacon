/**
 * Fork: ticking something off the shopping list counts as buying it, so shops
 * done in person teach Beacon too. Home Assistant lists don't say when an item
 * was ticked, so Beacon compares the list with what it last saw.
 */
import { useEffect } from 'react';
import { listItems, type ListItem } from '../api/grocery-write';
import { localDayKey } from '../api/date-keys';
import { countOf } from './draft';
import { parseShoppingLine } from './parse';
import { currentStore, readShopping, updateShopping, type OrderItem, type ShoppingStore } from './store';

const LOOK_EVERY = 2 * 60_000;
/** Unticked this soon, it was a slip. Later, it's the list being used again. */
const SLIP = 10 * 60_000;

/** The store with new ticks added as bought, or the same store when there's nothing new. */
export function countTicks(store: ShoppingStore, listId: string, items: ListItem[], now: Date): ShoppingStore {
  const today = localDayKey(now);
  const done = items.filter((item) => item.done);
  const uids = done.map((item) => item.uid).sort();
  // The first look only learns what's already ticked.
  if (store.ticked?.listId !== listId) return { ...store, ticked: { listId, uids } };
  const before = new Set(store.ticked.uids);
  const fresh = done.filter((item) => !before.has(item.uid));
  const open = new Set(items.filter((item) => !item.done).map((item) => item.uid));
  const slip = (item: OrderItem) => item.uid !== undefined && open.has(item.uid) && now.getTime() - (item.at ?? 0) < SLIP;
  const slipped = store.orders.some((order) => order.items.some(slip));
  if (fresh.length === 0 && !slipped && uids.length === before.size) return store;

  const orders = store.orders
    .map((order) => ({ ...order, items: order.items.filter((item) => !slip(item)) }))
    .filter((order) => order.items.length > 0);
  const choices = { ...store.choices };
  const counts = { ...store.counts };
  const settled = { ...store.settled };
  for (const item of fresh) {
    if (settled[item.uid]) { delete settled[item.uid]; continue; }
    const at = item.doneAt ? new Date(item.doneAt) : now;
    const date = Number.isNaN(at.getTime()) || at > now ? today : localDayKey(at);
    for (const line of parseShoppingLine(item.summary)) {
      const count = countOf(line, !store.fromDinners[line.key]);
      const bought: OrderItem = {
        key: line.key,
        name: line.name,
        ...(count ? { qty: count.n } : {}),
        ...(count?.loose ? { loose: true } : {}),
        uid: item.uid,
        at: now.getTime(),
      };
      const day = orders.find((order) => order.ticked && order.date === date);
      if (day) day.items.push(bought);
      else orders.push({ date, items: [bought], ticked: true });
      delete choices[line.key];
      delete counts[line.key];
    }
  }
  return { ...store, orders, choices, counts, settled, ticked: { listId, uids } };
}

/** Looks at the list once. Quiet when it can't be read: the next look catches up. */
export async function lookForTicks(listId: string): Promise<void> {
  try {
    const items = await listItems(listId);
    const now = new Date();
    const store = await readShopping();
    if (countTicks(store, listId, items, now) === store) return;
    await updateShopping((stored) => countTicks(currentStore(stored, localDayKey(now)), listId, items, now));
  } catch {
    /* next time */
  }
}

/** Keeps looking while Beacon is open. The kitchen screen always is. */
export function useCountTicks(listId: string, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const look = () => { if (!document.hidden) void lookForTicks(listId); };
    look();
    const timer = window.setInterval(look, LOOK_EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [listId, enabled]);
}
