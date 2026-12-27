import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_DONE_EVENT, useChores } from './useChores';

// Fork: the celebration waits only for chores that run today.
describe('all done with weekday chores', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  });
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('celebrates when the only chore left is on another day', async () => {
    const { result } = renderHook(() => useChores());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const base = { icon: '*', value_cents: 1, frequency: 'daily' as const, assigned_to: ['robin'] };
    const tomorrow = (new Date().getDay() + 1) % 7;
    await act(async () => { await result.current.addChore({ ...base, name: 'Dishes' }); });
    await act(async () => { await result.current.addChore({ ...base, name: 'Bins', daysOfWeek: [tomorrow] }); });
    const onDone = vi.fn();
    window.addEventListener(ALL_DONE_EVENT, onDone);
    const dishes = result.current.chores.find((c) => c.name === 'Dishes')!;
    await act(async () => { await result.current.completeChore(dishes.id, 'robin'); });
    window.removeEventListener(ALL_DONE_EVENT, onDone);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
