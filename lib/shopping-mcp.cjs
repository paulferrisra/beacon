'use strict';

/**
 * Fork: the shopping side of the MCP server. Beacon's own lists, what's been
 * bought before, the coming dinners' ingredients, notes about how the family
 * shops, and Willys. It hands over facts; the assistant does the thinking.
 * Filling the basket needs a yes from a person, and nothing here checks out.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { addCalendarDays, localDayKey } = require('../src/api/local-day-key.cjs');
const { applyMealMigration } = require('./meal-plan-files.cjs');
const { createWillys } = require('./willys.cjs');

const TASKS = 'beacon-local-tasks.json';
const NOTES = 'fork_shopping_notes.json';
const SHOPPING_LIST = 'beacon-shopping';
/** The app's own lists, before anyone has changed them. */
const DEFAULT_LISTS = [{ id: 'beacon-todo', name: 'To-Do' }, { id: SHOPPING_LIST, name: 'Shopping List' }];
/** What people call the list the app shops from. */
const SHOPPING_NAMES = new Set(['shopping', 'shopping list', 'grocery', 'groceries', 'grocery list']);
const MAX_NOTES = 200;
const MAX_QUERIES = 10;
const PRODUCTS_EACH = 8;
/** An amount set in the app's draft lasts this long. */
const COUNT_DAYS = 2;

const WILLYS_PROBLEMS = {
  no_login: 'There is no Willys login. A person signs in on Beacon under Settings → Integrations → Willys. Never ask for the password here.',
  bad_login: 'Willys refused the saved login. A person needs to sign in again on Beacon under Settings → Integrations → Willys.',
  unreachable: "Willys can't be reached from here. It only answers from Sweden.",
  bad_request: 'Willys needs product codes like 101233933_ST and whole amounts from 1 to 99.',
  failed: "Willys didn't answer properly. Try again later.",
};

const LIST_NAME = { type: 'string', description: 'List name or id. "shopping" is the list Beacon shops from.' };

const SHOPPING_TOOLS = [
  {
    name: 'beacon_update_list_item',
    description: 'Change the text of a list item. The amount is part of the text: "Milk, 8" means eight cartons.',
    inputSchema: {
      type: 'object',
      properties: {
        list_name: LIST_NAME,
        item: { type: 'string', description: 'The item text or uid as it is now' },
        text: { type: 'string', description: 'The new text, e.g. "Milk, 8"' },
      },
      required: ['list_name', 'item', 'text'],
    },
  },
  {
    name: 'beacon_remove_list_item',
    description: "Take an item off a list without counting it as bought, e.g. a duplicate. Ask first when the person didn't name the item. For things that were bought, use beacon_check_item.",
    inputSchema: {
      type: 'object',
      properties: { list_name: LIST_NAME, item: { type: 'string', description: 'The item text or uid' } },
      required: ['list_name', 'item'],
    },
  },
  {
    name: 'beacon_get_shopping',
    description: 'Everything for planning a shop: what is on the shopping list, the notes on how this family buys things, what was bought before (how often, how many, which product), and the coming dinners with their ingredients. Read this first, and follow the notes.',
    inputSchema: {
      type: 'object',
      properties: { days: { type: 'number', description: 'Days of dinners to include, today first (default 7, at most 21)' } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'beacon_set_shopping_note',
    description: 'Remember how this family buys something: which kind, whether it keeps, how many to stock up to. E.g. item "Milk", note "Oat, long-life, no fridge needed. Stock up to 12 on offer." Replaces the note for that item; an empty note removes it. Save only what a person said.',
    inputSchema: {
      type: 'object',
      properties: {
        item: { type: 'string', description: 'The item, e.g. "Milk"' },
        note: { type: 'string', description: 'The note, at most 300 characters. Empty removes it.' },
      },
      required: ['item', 'note'],
    },
  },
  {
    name: 'beacon_willys_search',
    description: 'Search Willys (Swedish supermarket) for products, prices and current offers. Search in Swedish: "havredryck", not "oat milk". An offer says how many it takes (needs), the limit per household, whether it is for Willys Plus members, and its last day (until). Only suggest buying extra when it keeps until it would be used.',
    inputSchema: {
      type: 'object',
      properties: {
        queries: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: MAX_QUERIES, description: `Up to ${MAX_QUERIES} searches` },
      },
      required: ['queries'],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'beacon_willys_fill_basket',
    description: "Put products in the family's Willys basket. Show the person the products and amounts first, and call this only after they say yes. Brings the basket up to these amounts, so sending it twice adds nothing. It never checks out: they pay on Willys.",
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              code: { type: 'string', description: 'Product code from beacon_willys_search or past shops' },
              qty: { type: 'number', description: 'How many should be in the basket' },
            },
            required: ['code', 'qty'],
          },
        },
        confirmed: { type: 'boolean', description: 'True only when a person has said yes to these products and amounts' },
      },
      required: ['items', 'confirmed'],
    },
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
];

const clean = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
const array = (value) => (Array.isArray(value) ? value : []);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const dayNumber = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** Past shops, one row per thing, most recently bought first. */
function boughtBefore(orders, today) {
  const things = new Map();
  for (const order of array(orders)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(order?.date) || order.date > today) continue;
    for (const item of array(order.items)) {
      if (!item?.key) continue;
      const thing = things.get(item.key) ?? { name: item.name || item.key, days: new Map() };
      const day = thing.days.get(order.date) ?? { qty: 0 };
      day.qty += Number(item.qty) || 0;
      day.pieces = item.loose === true;
      thing.days.set(order.date, day);
      if (item.product?.name) thing.product = { name: item.product.name, ...(item.product.code ? { code: item.product.code } : {}) };
      things.set(item.key, thing);
    }
  }
  return [...things.values()].map(({ name, days, product }) => {
    const shops = [...days].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-10);
    const amounts = shops.map(([, day]) => day.qty).filter((n) => n > 0);
    const gaps = shops.slice(1).map(([date], i) => dayNumber(date) - dayNumber(shops[i][0]));
    const [last, latest] = shops[shops.length - 1];
    return {
      name,
      last_bought: last,
      times: days.size,
      ...(latest.qty > 0 ? { last_amount: latest.qty } : {}),
      ...(amounts.length > 0 ? { usual_amount: median(amounts), unit: latest.pieces ? 'pieces' : 'packs' } : {}),
      // Two gaps or more, or it's not a habit yet.
      ...(gaps.length >= 2 ? { about_every_days: Math.round(median(gaps)) } : {}),
      ...(product ? { product } : {}),
    };
  }).sort((a, b) => (a.last_bought < b.last_bought ? 1 : -1));
}

/** deps: dataDir, haRequest, resolveHaList, willys (tests). */
function createShoppingTools({ dataDir, haRequest, resolveHaList, willys = createWillys({
  file: path.join(dataDir, 'fork-private', 'willys.json'), base: process.env.BEACON_WILLYS_URL || undefined,
}) }) {
  /** A missing file is the fallback. A broken one throws, so it's never written over. */
  function read(file, fallback) {
    let raw;
    try {
      raw = fs.readFileSync(path.join(dataDir, file), 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
    return JSON.parse(raw) ?? fallback;
  }

  function write(file, value) {
    const target = path.join(dataDir, file);
    const tmp = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(tmp, target);
  }

  function tasks() {
    const rows = read(TASKS, []);
    if (!Array.isArray(rows)) throw new Error("Beacon's lists can't be read");
    return rows;
  }

  const shoppingListId = () => object(read('beacon-settings.json', {})).defaultGroceryList || SHOPPING_LIST;

  /** Which list a name means: Beacon's own come first, then Home Assistant's. */
  async function findList(name) {
    const wanted = clean(name, 200);
    const own = array(read('beacon-local-task-lists.json', DEFAULT_LISTS)).filter((list) => list?.id && list?.name);
    const lower = wanted.toLowerCase();
    let id = own.find((list) => list.id === wanted)?.id;
    if (!id && SHOPPING_NAMES.has(lower)) id = shoppingListId();
    if (!id && !lower.startsWith('todo.')) id = own.find((list) => same(list.name, wanted))?.id;
    if (id && !id.startsWith('todo.')) return { id, name: own.find((list) => list.id === id)?.name ?? 'Shopping List', own: true };
    const entityId = id ?? await resolveHaList(wanted).catch((err) => {
      throw new Error(`${err.message}. Beacon's own lists: ${own.map((list) => list.name).join(', ')}`);
    });
    return { id: entityId, name: entityId, own: false };
  }

  async function itemsOn(list) {
    if (list.own) {
      return tasks().filter((task) => task?.listId === list.id)
        .map((task) => ({ uid: task.id, summary: task.summary, status: task.status }));
    }
    const res = await haRequest('POST', '/api/services/todo/get_items?return_response', { entity_id: list.id });
    return res?.service_response?.[list.id]?.items || [];
  }

  /** Changes one of Beacon's own items. Reads and writes in one go, so nothing slips in between. */
  function changeOwn(list, item, wantedStatus, change) {
    const rows = tasks();
    const matches = rows.filter((task) => task?.listId === list.id && (task.id === item || same(String(task.summary), String(item))));
    const found = matches.find((task) => task.status === wantedStatus) ?? matches[0];
    if (!found) throw new Error(`"${item}" isn't on ${list.name}. Read the list for the exact text.`);
    write(TASKS, rows.flatMap((task) => {
      if (task !== found) return [task];
      const next = change(task);
      return next ? [next] : [];
    }));
    return found;
  }

  const setStatus = async (args, done) => {
    const list = await findList(args.list_name);
    const status = done ? 'completed' : 'needs_action';
    if (list.own) {
      changeOwn(list, args.item, done ? 'needs_action' : 'completed', ({ completedAt, ...task }) => ({
        ...task, status, ...(done ? { completedAt: completedAt ?? new Date().toISOString() } : {}),
      }));
    } else {
      await haRequest('POST', '/api/services/todo/update_item', { entity_id: list.id, item: args.item, status });
    }
    return { success: true, message: `${done ? 'Checked off' : 'Unchecked'} "${args.item}" on ${list.name}` };
  };

  function dinners(days, today) {
    const migrated = applyMealMigration(dataDir);
    const recipes = new Map();
    for (const file of ['beacon_recipes.json', 'fork_cookbook.json']) {
      for (const recipe of array(object(read(file, {})).recipes)) if (recipe?.id) recipes.set(recipe.id, recipe);
    }
    const end = addCalendarDays(today, days);
    return array(migrated.planMalformed ? [] : migrated.plan)
      .filter((entry) => entry?.meal_type === 'Dinner' && entry.name && entry.date >= today && entry.date < end)
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .flatMap((entry) => [entry, ...array(entry.extras)].filter((dish) => dish?.name).map((dish) => ({
        date: entry.date,
        name: dish.name,
        // Headings such as "For the sauce:" aren't something to buy.
        ingredients: array(recipes.get(dish.recipe_id)?.ingredients)
          .filter((line) => typeof line === 'string' && line.trim() && !(/:\s*$/.test(line) && line.length < 60)),
      })));
  }

  const handlers = {
    async beacon_add_list_item(args) {
      const list = await findList(args.list_name);
      const summary = clean(args.item, 300);
      if (!summary) throw new Error('item is empty');
      if (list.own) {
        write(TASKS, [...tasks(), {
          id: `local-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
          summary,
          status: 'needs_action',
          listId: list.id,
          createdAt: new Date().toISOString(),
        }]);
      } else {
        await haRequest('POST', '/api/services/todo/add_item', { entity_id: list.id, item: summary });
      }
      return { success: true, message: `Added "${summary}" to ${list.name}` };
    },

    async beacon_get_list_items(args) {
      const list = await findList(args.list_name);
      return { entity_id: list.id, items: await itemsOn(list) };
    },

    beacon_check_item: (args) => setStatus(args, true),
    beacon_uncheck_item: (args) => setStatus(args, false),

    async beacon_update_list_item(args) {
      const list = await findList(args.list_name);
      const summary = clean(args.text, 300);
      if (!summary) throw new Error('text is empty');
      if (list.own) changeOwn(list, args.item, 'needs_action', (task) => ({ ...task, summary }));
      else await haRequest('POST', '/api/services/todo/update_item', { entity_id: list.id, item: args.item, rename: summary });
      return { success: true, message: `Changed "${args.item}" to "${summary}" on ${list.name}` };
    },

    async beacon_remove_list_item(args) {
      const list = await findList(args.list_name);
      if (list.own) changeOwn(list, args.item, 'needs_action', () => null);
      else await haRequest('POST', '/api/services/todo/remove_item', { entity_id: list.id, item: args.item });
      return { success: true, message: `Removed "${args.item}" from ${list.name}` };
    },

    async beacon_get_shopping(args) {
      const today = localDayKey();
      const days = Math.min(21, Math.max(1, Math.round(Number(args.days) || 7)));
      const list = await findList('shopping');
      const store = object(read('fork_shopping.json', {}));
      const since = addCalendarDays(today, -COUNT_DAYS);
      const set = Object.entries(object(store.counts)).filter(([, count]) => count?.date > since).map(([item, count]) => ({ item, amount: count.n }));
      return {
        today,
        list: list.name,
        to_buy: (await itemsOn(list)).filter((item) => item.status !== 'completed').map(({ uid, summary }) => ({ uid, text: summary })),
        notes: Object.values(object(read(NOTES, {}))),
        // These win over the list's own text in the app.
        ...(set.length > 0 ? { amounts_set_in_app: set } : {}),
        bought_before: boughtBefore(store.orders, today),
        dinners: dinners(days, today),
        willys: await willys.status(),
      };
    },

    async beacon_set_shopping_note(args) {
      const item = clean(args.item, 80);
      const note = clean(args.note, 300);
      if (!item) throw new Error('item is empty');
      // A Map, so an item called "__proto__" is only a name.
      const notes = new Map(Object.entries(object(read(NOTES, {}))));
      const key = item.toLowerCase();
      if (note) notes.set(key, { item, note });
      else notes.delete(key);
      if (notes.size > MAX_NOTES) throw new Error(`There's room for ${MAX_NOTES} notes`);
      write(NOTES, Object.fromEntries(notes));
      return { success: true, message: note ? `Noted for ${item}: ${note}` : `Removed the note for ${item}` };
    },

    async beacon_willys_search(args) {
      const queries = array(args.queries).map((q) => clean(q, 80)).filter(Boolean);
      if (queries.length === 0 || queries.length > MAX_QUERIES) throw new Error(`Send 1 to ${MAX_QUERIES} searches`);
      const results = [];
      for (const query of queries) {
        const products = (await willys.search(query)).slice(0, PRODUCTS_EACH);
        results.push({ query, products: products.map(({ image, ...product }) => product) });
      }
      return { results };
    },

    async beacon_willys_fill_basket(args) {
      if (args.confirmed !== true) {
        return { success: false, error: 'Show the person the products and amounts, and send confirmed: true once they say yes.' };
      }
      const { inBasket, missing, total } = await willys.fillBasket(args.items);
      return { success: missing.length === 0, in_basket: inBasket, missing, basket_total: total, next: 'They check and pay on willys.se. Beacon never checks out.' };
    },
  };

  return {
    handles: (name) => Object.hasOwn(handlers, name),
    async call(name, args) {
      try {
        return await handlers[name](args ?? {});
      } catch (err) {
        if (err?.code && Object.hasOwn(WILLYS_PROBLEMS, err.code)) return { success: false, error: WILLYS_PROBLEMS[err.code] };
        throw err;
      }
    },
  };
}

module.exports = { SHOPPING_TOOLS, createShoppingTools, boughtBefore };
