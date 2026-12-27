/**
 * Fork: drop-off and pick-up answers, stored on the hub (`fork-rides`) and
 * shared by the event editor and the dashboard. Other screens pick a change
 * up within a minute.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { loadData, loadDataSync, saveData } from '../api/beacon-store';
import { normalizeRides, withRides, type RideLegs, type Rides } from '../../lib/rides.cjs';
import type { CalendarEvent } from '../types';

const KEY = 'fork-rides';
let current: Rides = normalizeRides(loadDataSync<unknown>(KEY, null));
const listeners = new Set<() => void>();
let queue: Promise<unknown> = Promise.resolve();

function set(next: Rides) {
  current = next;
  listeners.forEach((fn) => fn());
}

const read = async () => normalizeRides(await loadData<unknown>(KEY, null));

/** Read, change, write – one at a time, on top of what other screens saved. */
export function saveRides(event: Pick<CalendarEvent, 'title' | 'calendarId' | 'start' | 'description'>, legs: RideLegs, every: boolean): Promise<void> {
  // Shown at once; the stored copy follows.
  set(withRides(current, event, legs, every, Date.now()));
  const job = queue.then(async () => {
    const next = withRides(await read(), event, legs, every, Date.now());
    await saveData(KEY, next, { awaitServer: true });
    set(next);
  });
  queue = job.catch(() => undefined);
  return job;
}

export function useRides(): Rides {
  const rides = useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => current,
  );
  useEffect(() => {
    const refresh = () => { queue = queue.then(async () => set(await read())).catch(() => undefined); };
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  }, []);
  return rides;
}
