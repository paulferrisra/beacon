/**
 * Fork: the shopping draft. The shopping list, the next week's dinners and the
 * things you usually buy, as one list in three parts: Buy, Probably have
 * (Beacon's guess) and Have (someone said so).
 * Plain rules, no AI, and every item says why it's there.
 */
import { addCalendarDays } from '../api/date-keys';
import { GROCERY_BY_KEY } from './groceries';
import { listText, mergeLines, parseShoppingLine, shortfall, type Amounts, type ShoppingLine, type Unit } from './parse';
import { MAX_HAVE_DAYS, PRODUCT_CODE, type ShopProduct, type ShoppingStore, type Side } from './store';

/** Days of dinners a shop covers, today included. */
export const DINNER_DAYS = 7;
/** Bought this recently, a dinner's ingredient is probably still in the fridge. */
const FRESH_DAYS = 4;

export type Reason =
  | { type: 'list' }
  | { type: 'dinner'; date: string; name: string }
  /** qty: how many the last ones were, when it was more than one. */
  | { type: 'usual'; every: number; qty?: number }
  | { type: 'bought'; ago: number; qty?: number }
  /** Someone said it's there. */
  | { type: 'checked'; ago: number }
  | { type: 'pantry' };

export interface DraftItem extends ShoppingLine {
  /** have: someone said so. maybe: Beacon's guess. */
  side: Side | 'maybe';
  /** Where the rules put it, before anyone tapped. */
  suggested: 'buy' | 'maybe';
  /** How many to buy, or undefined for loose things nobody has put a number on. */
  count?: Count;
  reasons: Reason[];
  /** The shopping-list items it covers, to tick off when it's bought. */
  uids: string[];
  product?: ShopProduct;
}

export interface DraftDinner {
  date: string;
  name: string;
  ingredients: string[];
}

export interface Count {
  n: number;
  /** Pieces (6 eggs), not packs. */
  loose: boolean;
}

export interface Usual {
  key: string;
  name: string;
  /** Days the last lot should last, however many that was. Null when bought on fewer than three days. */
  lasts: number | null;
  /** Days since it was last bought. */
  ago: number;
  /** How many the last lot was, when known. */
  last?: Count;
  /** How many it usually is, in pieces and in packs. */
  typical: { loose?: number; packs?: number };
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Cloves in a head of garlic, near enough. */
const CLOVES = 10;

/**
 * How many a line means. "Eggs, 6" is six eggs. "Milk, 2" is two cartons when
 * a person wrote it, but a recipe's "2 bay leaves" isn't two packs.
 */
export function countOf(line: Pick<ShoppingLine, 'key' | 'amounts'>, written: boolean): Count | undefined {
  const { amounts } = line;
  const pieces = (amounts[''] ?? 0) + (line.key === 'garlic' ? (amounts.clove ?? 0) / CLOVES : 0);
  const loose = GROCERY_BY_KEY.get(line.key)?.loose ?? false;
  if (loose && pieces > 0) return { n: Math.ceil(pieces - 0.01), loose };
  const packs = (amounts.can ?? 0) + (amounts.pack ?? 0) + (amounts.bunch ?? 0) + (amounts.head ?? 0) + (written ? amounts[''] ?? 0 : 0);
  return packs > 0 ? { n: Math.ceil(packs - 0.01), loose: false } : undefined;
}

/**
 * How long each thing lasts, from past shops. Each gap is divided by how much
 * was bought at its start, so two cartons in a week isn't one a week. A shop
 * with no number counts as the usual amount.
 */
export function usualsOf(store: ShoppingStore, today: string): Map<string, Usual> {
  const bought = new Map<string, { name: string; days: Map<number, { loose: number; packs: number }> }>();
  for (const order of store.orders) {
    if (order.date > today) continue;
    for (const item of order.items) {
      const seen = bought.get(item.key) ?? { name: item.name, days: new Map() };
      seen.name = item.name;
      const day = seen.days.get(dayNumber(order.date)) ?? { loose: 0, packs: 0 };
      day[item.loose ? 'loose' : 'packs'] += item.qty ?? 0;
      seen.days.set(dayNumber(order.date), day);
      bought.set(item.key, seen);
    }
  }
  const now = dayNumber(today);
  return new Map([...bought].map(([key, { name, days }]) => {
    // The last ten: habits change.
    const recent = [...days].sort(([a], [b]) => a - b).slice(-10);
    const usually = (unit: 'loose' | 'packs') => {
      const known = recent.map(([, amount]) => amount[unit]).filter((n) => n > 0);
      return known.length > 0 ? median(known) : undefined;
    };
    const typical = { loose: usually('loose'), packs: usually('packs') };
    // 1 is the usual amount, 2 is twice that.
    const sizes = recent.map(([, amount]) => {
      const size = (typical.loose ? amount.loose / typical.loose : 0) + (typical.packs ? amount.packs / typical.packs : 0);
      return size > 0 ? size : 1;
    });
    const each = recent.slice(1).map(([day], i) => (day - recent[i][0]) / sizes[i]);
    const [lastDay, amount] = recent[recent.length - 1];
    return [key, {
      key,
      name,
      lasts: each.length >= 2 ? Math.max(1, Math.round(median(each) * sizes[sizes.length - 1])) : null,
      ago: now - lastDay,
      ...(amount.loose > 0 ? { last: { n: amount.loose, loose: true } } : amount.packs > 0 ? { last: { n: amount.packs, loose: false } } : {}),
      typical,
    }];
  }));
}

/** Due when most of the last lot should be gone; given up on after three times that. */
export function isDue(usual: Usual): boolean {
  return usual.lasts !== null && usual.ago >= usual.lasts * 0.8 && usual.ago <= Math.max(usual.lasts * 3, 21);
}

function stillHave(usual: Usual | undefined, need: Count | undefined): boolean {
  if (!usual) return false;
  if (usual.lasts !== null ? usual.ago >= usual.lasts * 0.8 : usual.ago > FRESH_DAYS) return false;
  if (!need || !usual.last || need.loose !== usual.last.loose) return true;
  // Fresh from the shop it's all there; after that it runs down evenly.
  const left = usual.ago <= FRESH_DAYS || usual.lasts === null ? usual.last.n : usual.last.n * (1 - usual.ago / usual.lasts);
  return need.n <= left + 0.01;
}

/** How long someone's Have holds: half of what a lot lasts, or a week. */
function haveDays(usual: Usual | undefined): number {
  return usual?.lasts ? Math.min(MAX_HAVE_DAYS, Math.max(2, Math.round(usual.lasts / 2))) : 7;
}

/** How many to buy: what someone set or wrote, else what's needed or the usual amount, whichever is more. */
function toBuy(item: ShoppingLine, written: Count | undefined, usual: Usual | undefined, set: number | undefined): Count | undefined {
  const need = countOf(item, false);
  const loose = (written ?? need)?.loose ?? (GROCERY_BY_KEY.get(item.key)?.loose ?? false);
  if (set) return { n: set, loose };
  const needed = need && need.loose === loose ? need.n : 0;
  if (written) return { n: Math.max(written.n, needed), loose };
  const n = Math.max(needed, Math.round((loose ? usual?.typical.loose : usual?.typical.packs) ?? 0), loose ? 0 : 1);
  return n > 0 ? { n, loose } : undefined;
}

function largest(a: Amounts, b: Amounts): Amounts {
  const extra = shortfall(b, a);
  if (!extra || Object.keys(a).length === 0) return Object.keys(a).length === 0 ? b : a;
  const out: Amounts = { ...a };
  for (const [unit, value] of Object.entries(extra)) out[unit as keyof Amounts] = (out[unit as keyof Amounts] ?? 0) + value;
  return out;
}

/** What the dinners need, added up. */
export function dinnerNeeds(dinners: DraftDinner[]): ShoppingLine[] {
  return mergeLines(dinners.flatMap((dinner) => dinner.ingredients.flatMap(parseShoppingLine)));
}

/**
 * The needs that a list doesn't cover yet, so adding the week twice adds nothing.
 * `spokenFor` is what's on the list for other weeks' dinners.
 */
export function missingFrom(needs: ShoppingLine[], onList: string[], spokenFor: ShoppingLine[] = []): ShoppingLine[] {
  const there = new Map(mergeListed(onList.flatMap(parseShoppingLine)).map((line) => [line.key, line.amounts]));
  for (const line of spokenFor) {
    const amounts = there.get(line.key);
    if (!amounts) continue;
    // As the list has it, rounded.
    const written = parseShoppingLine(listText(line))[0]?.amounts ?? line.amounts;
    there.set(line.key, Object.fromEntries(Object.entries(amounts).map(([unit, value]) => [unit, Math.max(0, value - (written[unit as Unit] ?? 0))])));
  }
  return needs.flatMap((need) => {
    const amounts = shortfall(need.amounts, there.get(need.key));
    // Needed "to taste", and it's on the list in some amount.
    if (!amounts || (there.has(need.key) && Object.keys(need.amounts).length === 0)) return [];
    return [{ ...need, amounts }];
  });
}

/** On a list, "milk" with no amount means enough milk, whatever another line says. */
function mergeListed(lines: ShoppingLine[]): ShoppingLine[] {
  const open = new Set(lines.filter((line) => Object.keys(line.amounts).length === 0).map((line) => line.key));
  return mergeLines(lines).map((line) => (open.has(line.key) ? { ...line, amounts: {} } : line));
}

export function buildDraft({ list, dinners, store, today }: {
  list: Array<{ uid: string; summary: string }>;
  dinners: DraftDinner[];
  store: ShoppingStore;
  today: string;
}): DraftItem[] {
  const usuals = usualsOf(store, today);
  const end = addCalendarDays(today, DINNER_DAYS);
  const coming = dinners.filter((dinner) => dinner.date >= today && dinner.date < end).sort((a, b) => (a.date < b.date ? -1 : 1));
  const items = new Map<string, DraftItem & { wanted: boolean; written: Count | undefined }>();
  const start = (line: ShoppingLine) => {
    const item = items.get(line.key) ?? { ...line, amounts: {}, side: 'buy', suggested: 'buy', reasons: [], uids: [], wanted: false, written: undefined };
    items.set(line.key, item);
    return item;
  };

  const needs = new Map(dinnerNeeds(coming).map((line) => [line.key, line]));
  const listed = list.flatMap(({ uid, summary }) => {
    const lines = parseShoppingLine(summary);
    // Nothing Beacon can read, "🎂" say, is still on the list.
    const read = lines.length > 0 ? lines : [{ key: summary.trim().toLowerCase(), name: summary.trim(), amounts: {}, pantry: false }];
    return summary.trim() ? read.map((line) => ({ uid, line })) : [];
  });
  for (const line of mergeLines(listed.map((entry) => entry.line))) {
    const item = start(line);
    item.amounts = line.amounts;
    item.uids = [...new Set(listed.filter((entry) => entry.line.key === line.key).map((entry) => entry.uid))];
    // Put there by Shop for the week, it's the dinners asking, not a person.
    item.wanted = !(store.fromDinners[line.key] && needs.has(line.key));
    if (item.wanted) {
      item.reasons.push({ type: 'list' });
      item.written = countOf(line, true);
    }
  }
  for (const need of needs.values()) {
    const item = start(need);
    item.amounts = largest(item.amounts, need.amounts);
    for (const dinner of coming) {
      if (dinner.ingredients.some((line) => parseShoppingLine(line).some((l) => l.key === need.key))) {
        item.reasons.push({ type: 'dinner', date: dinner.date, name: dinner.name });
      }
    }
  }
  for (const usual of usuals.values()) {
    if (!isDue(usual)) continue;
    const grocery = GROCERY_BY_KEY.get(usual.key);
    const item = start({ key: usual.key, name: grocery?.name ?? usual.name, sv: grocery?.sv, amounts: {}, pantry: grocery?.pantry ?? false });
    item.reasons.push({ type: 'usual', every: usual.lasts!, ...many(usual) });
  }

  return [...items.values()].map(({ wanted, written, ...item }) => {
    const usual = usuals.get(item.key);
    const due = item.reasons.some((reason) => reason.type === 'usual');
    let suggested: DraftItem['suggested'] = 'buy';
    if (!wanted && !due) {
      if (stillHave(usual, countOf(item, false))) {
        suggested = 'maybe';
        item.reasons.push({ type: 'bought', ago: usual!.ago, ...many(usual!) });
      } else if (item.pantry) {
        suggested = 'maybe';
        item.reasons.push({ type: 'pantry' });
      }
    }
    const choice = store.choices[item.key];
    let side: DraftItem['side'] = suggested;
    if (choice?.to === 'buy') side = 'buy';
    if (choice?.to === 'have') {
      const ago = dayNumber(today) - dayNumber(choice.date);
      const writtenSince = wanted && item.uids.some((uid) => !choice.uids?.includes(uid));
      if (ago < haveDays(usual) && !writtenSince) {
        side = 'have';
        item.reasons.push({ type: 'checked', ago });
      }
    }
    const product = store.products[item.key];
    const count = toBuy(item, written, usual, store.counts[item.key]?.n);
    return { ...item, suggested, side, ...(count ? { count } : {}), ...(product ? { product } : {}) };
  });
}

function many(usual: Usual): { qty?: number } {
  return usual.last && usual.last.n > 1 ? { qty: usual.last.n } : {};
}

/** Products bought before that could be this item, best match first. */
export function productIdeas(item: Pick<ShoppingLine, 'key' | 'name' | 'sv'>, store: ShoppingStore): ShopProduct[] {
  const forms = GROCERY_BY_KEY.get(item.key)?.forms ?? [item.name.toLowerCase()];
  const seen = new Map<string, { product: ShopProduct; score: number }>();
  for (const order of store.orders) {
    for (const { key, product } of order.items) {
      if (!product) continue;
      const name = product.name.toLowerCase();
      const score = key === item.key ? 2 : forms.some((form) => form.length > 2 && name.includes(form)) ? 1 : 0;
      // Later orders last, so the newest wins its place.
      if (score > 0) seen.set(product.code ?? name, { product, score });
    }
  }
  return [...seen.values()].reverse().sort((a, b) => b.score - a.score).slice(0, 6).map((entry) => entry.product);
}

/** A pasted product link, a code with a name, or just a name. */
export function productFromInput(input: string): ShopProduct | null {
  const raw = input.trim().slice(0, 500);
  if (!raw) return null;
  const code = raw.match(PRODUCT_CODE)?.[0];
  let name = raw;
  if (/^https?:\/\//i.test(raw)) {
    let path: string;
    try {
      path = decodeURIComponent(new URL(raw).pathname);
    } catch {
      return null;
    }
    if (!code) return null;
    name = path.split('/').pop()!.replace(code, '').replace(/[-_]+/g, ' ').trim();
  } else if (code) {
    name = raw.replace(code, '').replace(/\s+/g, ' ').trim();
  }
  return { name: name || code!, ...(code ? { code } : {}) };
}
