import { loadData, saveData } from './beacon-store';
import { callHaService } from './ha-rest';

/**
 * Append ingredients using the grocery list's existing write path.
 * Home Assistant todo entities go through todo.add_item.
 * The built-in Shopping List goes through the local task store GroceryView writes.
 * Grocy is intentionally not used.
 */

const TASKS_KEY = 'beacon-local-tasks';

interface LocalTask {
  id: string;
  summary: string;
  status: 'needs_action' | 'completed';
  listId: string;
  createdAt: string;
}

export interface OpenListItem {
  uid: string;
  summary: string;
}

export interface ListItem extends OpenListItem {
  done: boolean;
  /** When it was ticked, where the list keeps that (Beacon's own do). */
  doneAt?: string;
}

/** Fork: everything on a list, ticked or not. Throws when the list can't be read. */
export async function listItems(listId: string): Promise<ListItem[]> {
  if (!listId.startsWith('todo.')) {
    const tasks = await loadData<unknown>(TASKS_KEY, []);
    return (Array.isArray(tasks) ? tasks as Array<LocalTask & { completedAt?: string }> : [])
      .filter((task) => task.listId === listId)
      .map((task) => ({ uid: task.id, summary: task.summary, done: task.status === 'completed', ...(task.completedAt ? { doneAt: task.completedAt } : {}) }));
  }
  const result = await callHaService('todo', 'get_items', { entity_id: listId }, true) as {
    service_response?: Record<string, { items?: Array<{ uid?: string; summary?: string; status?: string }> }>;
  } | null;
  const items = result?.service_response?.[listId]?.items;
  if (!Array.isArray(items)) throw new Error('list_unavailable');
  return items
    .filter((item) => typeof item.summary === 'string')
    .map((item) => ({ uid: item.uid || item.summary!, summary: item.summary!, done: item.status === 'completed' }));
}

/** Fork: what's on a list and not ticked. Throws when the list can't be read. */
export async function openListItems(listId: string): Promise<OpenListItem[]> {
  return (await listItems(listId)).filter((item) => !item.done).map(({ uid, summary }) => ({ uid, summary }));
}

/** Fork: put items on a list as they are, even when one reads the same as an item already there. */
export async function appendToList(listId: string, names: string[]): Promise<void> {
  if (names.length === 0) return;
  if (listId.startsWith('todo.')) {
    for (const name of names) await callHaService('todo', 'add_item', { entity_id: listId, item: name });
    return;
  }
  const stored = await loadData<unknown>(TASKS_KEY, []);
  const tasks = Array.isArray(stored) ? stored as LocalTask[] : [];
  const now = Date.now();
  const additions: LocalTask[] = names.map((summary, index) => ({
    id: `local-${now}-${index}-${Math.random().toString(36).slice(2, 8)}`,
    summary,
    status: 'needs_action',
    listId,
    createdAt: new Date().toISOString(),
  }));
  await saveData(TASKS_KEY, [...tasks, ...additions]);
}

/** Fork: tick items off a list, or untick them. */
export async function setListItems(listId: string, uids: string[], done: boolean): Promise<void> {
  if (uids.length === 0) return;
  const status = done ? 'completed' as const : 'needs_action' as const;
  if (listId.startsWith('todo.')) {
    for (const uid of uids) await callHaService('todo', 'update_item', { entity_id: listId, item: uid, status });
    return;
  }
  const wanted = new Set(uids);
  const tasks = await loadData<unknown>(TASKS_KEY, []);
  if (!Array.isArray(tasks)) return;
  await saveData(TASKS_KEY, (tasks as Array<LocalTask & { completedAt?: string }>).map((task) => (
    wanted.has(task.id) ? { ...task, status, completedAt: done ? new Date().toISOString() : undefined } : task
  )), { awaitServer: true });
}

export async function addIngredientsToGroceryList(
  ingredients: string[],
  listId = 'beacon-shopping',
): Promise<number> {
  const names = ingredients.map((item) => item.trim()).filter(Boolean);
  if (names.length === 0) return 0;

  // Fork: skip what's already on the list and not yet ticked, so adding a
  // recipe or a week twice doesn't double up. A list that can't be read is an
  // error, not an empty list.
  const open = new Set((await openListItems(listId)).map((item) => item.summary.trim().toLowerCase()));
  const fresh = names.filter((name) => {
    const key = name.toLowerCase();
    if (open.has(key)) return false;
    open.add(key);
    return true;
  });
  await appendToList(listId, fresh);
  return fresh.length;
}
