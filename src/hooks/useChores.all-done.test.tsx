import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_DONE_EVENT, useChores, type AllDoneDetail } from './useChores';

// Fork: each period is celebrated on its own, and only waits for chores that can still be done.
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

  it('celebrates the day, the week and the month separately, with one-time chores in the day', async () => {
    const { result } = renderHook(() => useChores());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    for (const frequency of ['daily', 'weekly', 'monthly', 'once'] as const) {
      await act(async () => { await result.current.addChore({ icon: '*', value_cents: 1, assigned_to: ['robin'], name: frequency, frequency }); });
    }
    const periods: string[] = [];
    const onDone = (e: Event) => { periods.push((e as CustomEvent<AllDoneDetail>).detail.period); };
    window.addEventListener(ALL_DONE_EVENT, onDone);
    for (const name of ['weekly', 'daily', 'once', 'monthly']) {
      const chore = result.current.chores.find((c) => c.name === name)!;
      await act(async () => { await result.current.completeChore(chore.id, 'robin'); });
    }
    window.removeEventListener(ALL_DONE_EVENT, onDone);
    // The day waits for the one-time chore, so it comes after the week.
    expect(periods).toEqual(['weekly', 'daily', 'monthly']);
  });

  it('counts only daily chores as the day\'s progress', async () => {
    const { result } = renderHook(() => useChores());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const base = { icon: '*', value_cents: 1, assigned_to: ['robin'] };
    await act(async () => { await result.current.addChore({ ...base, name: 'Bins', frequency: 'weekly' }); });
    expect(result.current.getMemberProgress('robin')).toEqual({ completed: 0, total: 1 });
    await act(async () => { await result.current.addChore({ ...base, name: 'Dishes', frequency: 'daily' }); });
    const dishes = result.current.chores.find((c) => c.name === 'Dishes')!;
    await act(async () => { await result.current.completeChore(dishes.id, 'robin'); });
    expect(result.current.getMemberProgress('robin')).toEqual({ completed: 1, total: 1 });
  });
});
