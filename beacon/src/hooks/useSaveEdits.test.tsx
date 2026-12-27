import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { loadData, loadDataSync, saveData } from '../api/beacon-store';
import { useLocalCalendar } from './useLocalCalendar';
import { useLocalTasks } from './useLocalTasks';

vi.mock('../api/beacon-store', () => ({ loadData: vi.fn(), loadDataSync: vi.fn(), saveData: vi.fn() }));

const server: Record<string, unknown> = {
  'beacon-local-tasks': [{ id: 'a', summary: 'Milk', status: 'needs_action', listId: 'beacon-shopping', createdAt: '' }],
  'beacon-local-task-lists': [{ id: 'beacon-shopping', name: 'Shopping' }, { id: 'beacon-1', name: 'Packing' }],
  'beacon-local-events': [{ id: 'e', title: 'Swimming', start: '2027-03-10', end: '2027-03-11' }],
};

beforeEach(() => {
  vi.mocked(loadDataSync).mockImplementation((_key, fallback) => fallback);
  vi.mocked(loadData).mockImplementation(async (key) => server[key] as never);
  vi.mocked(saveData).mockReset().mockResolvedValue(undefined);
});

it('a new device saves nothing over the shared lists, then saves its own edits', async () => {
  const { result } = renderHook(() => useLocalTasks());
  await waitFor(() => expect(result.current.tasks).toHaveLength(1));
  expect(result.current.lists).toHaveLength(2);
  expect(saveData).not.toHaveBeenCalled();
  act(() => { result.current.toggleTask('a'); });
  expect(vi.mocked(saveData).mock.calls).toEqual([['beacon-local-tasks', [expect.objectContaining({ id: 'a', status: 'completed' })]]]);
});

it('a new device saves nothing over the shared calendar', async () => {
  const { result } = renderHook(() => useLocalCalendar());
  await waitFor(() => expect(result.current.events).toHaveLength(1));
  expect(saveData).not.toHaveBeenCalled();
});
