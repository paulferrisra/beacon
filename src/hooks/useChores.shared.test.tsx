import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRewards } from '../rewards/useRewards';
import { useChores } from './useChores';

// Fork: a tick anywhere on the page reaches every copy of the chores.
describe('chore changes reach the whole page', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('moves the star total when a chore is ticked and unticked elsewhere', async () => {
    const list = renderHook(() => useChores());
    const rewards = renderHook(() => useRewards(true));
    await waitFor(() => expect(list.result.current.loaded).toBe(true));
    await act(async () => {
      await list.result.current.addChore({ name: 'Dishes', icon: '*', value_cents: 200, frequency: 'daily', assigned_to: ['milo'] });
    });
    const { id } = list.result.current.chores[0];
    await act(async () => { await list.result.current.completeChore(id, 'milo'); });
    await waitFor(() => expect(rewards.result.current.earned.milo).toBe(2));
    await act(async () => { await list.result.current.uncompleteChore(id, 'milo'); });
    await waitFor(() => expect(rewards.result.current.earned.milo ?? 0).toBe(0));
  });
});
