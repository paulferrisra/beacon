import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callHaService } from './ha-rest';
import { addIngredientsToGroceryList, openListItems, setListItems } from './grocery-write';

vi.mock('./ha-rest', () => ({ callHaService: vi.fn() }));
const call = vi.mocked(callHaService);

describe('addIngredientsToGroceryList', () => {
  it('appends ingredients to the built-in shopping list', async () => {
    localStorage.setItem('beacon-local-tasks', JSON.stringify([
      { id: 'local-1', summary: 'Milk', status: 'needs_action', listId: 'beacon-shopping', createdAt: '2026-11-20T00:00:00.000Z' },
    ]));

    const added = await addIngredientsToGroceryList([' pasta ', '', 'cheese'], 'beacon-shopping');

    expect(added).toBe(2);
    const tasks = JSON.parse(localStorage.getItem('beacon-local-tasks') ?? '[]') as Array<{ summary: string; listId: string; status: string }>;
    expect(tasks.map((task) => task.summary)).toEqual(['Milk', 'pasta', 'cheese']);
    expect(tasks.slice(1).every((task) => task.listId === 'beacon-shopping' && task.status === 'needs_action')).toBe(true);
  });
});

describe('a Home Assistant list', () => {
  const answer = (items: unknown) => ({ service_response: { 'todo.shopping': { items } } });
  beforeEach(() => { call.mockReset(); });

  it('skips what is there and open', async () => {
    call.mockResolvedValueOnce(answer([
      { uid: '1', summary: 'Milk', status: 'needs_action' },
      { uid: '2', summary: 'Eggs', status: 'completed' },
    ]));
    expect(await addIngredientsToGroceryList(['milk', 'Eggs', 'eggs', 'Rice'], 'todo.shopping')).toBe(2);
    expect(call.mock.calls.slice(1).map(([, service, data]) => [service, data])).toEqual([
      ['add_item', { entity_id: 'todo.shopping', item: 'Eggs' }],
      ['add_item', { entity_id: 'todo.shopping', item: 'Rice' }],
    ]);
  });

  it('adds nothing when the list cannot be read', async () => {
    call.mockResolvedValueOnce({});
    await expect(addIngredientsToGroceryList(['Milk'], 'todo.shopping')).rejects.toThrow('list_unavailable');
    expect(call).toHaveBeenCalledTimes(1);
  });
});

it('ticks local items off and back on', async () => {
  localStorage.setItem('beacon-local-tasks', JSON.stringify([
    { id: 'a', summary: 'Milk', status: 'needs_action', listId: 'beacon-shopping' },
    { id: 'b', summary: 'Eggs', status: 'needs_action', listId: 'beacon-shopping' },
    { id: 'c', summary: 'Post', status: 'needs_action', listId: 'beacon-todo' },
  ]));
  await setListItems('beacon-shopping', ['a'], true);
  expect((await openListItems('beacon-shopping')).map((item) => item.uid)).toEqual(['b']);
  await setListItems('beacon-shopping', ['a'], false);
  expect((await openListItems('beacon-shopping')).map((item) => item.uid)).toEqual(['a', 'b']);
});
