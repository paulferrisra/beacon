/**
 * Fork: countdowns stored on the hub (`fork-countdowns`), shared by the
 * event editor and the dashboard. One module-level copy so a change in the
 * editor shows on the dashboard at once; other screens pick it up within a
 * minute.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { loadData, loadDataSync, saveData } from '../api/beacon-store';
import { localDayKey } from '../api/date-keys';
import { countdownFor, normalizeCountdowns, type Countdown } from './model';

const KEY = 'fork-countdowns';
let current: Countdown[] = normalizeCountdowns(loadDataSync<unknown>(KEY, []));
const listeners = new Set<() => void>();

function set(next: Countdown[]) {
  current = next;
  listeners.forEach((fn) => fn());
}

async function refresh() {
  set(normalizeCountdowns(await loadData<unknown>(KEY, [])));
}

async function write(next: Countdown[]) {
  set(next);
  await saveData(KEY, next, { awaitServer: true });
}

/** Add or remove the countdown for an event, matched by title and day. */
export async function setCountdown(title: string, date: string, on: boolean, previous?: { title: string; date: string }) {
  let list = current;
  if (previous) {
    const old = countdownFor(list, previous.title, previous.date);
    if (old) list = list.filter((c) => c.id !== old.id);
  }
  const existing = countdownFor(list, title, date);
  if (on && !existing && title.trim()) {
    const id = `cd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    list = [...list, { id, title: title.trim(), date, since: localDayKey(new Date()) }];
  } else if (!on && existing) {
    list = list.filter((c) => c.id !== existing.id);
  }
  if (list !== current) await write(list);
}

export function useCountdowns(): Countdown[] {
  const list = useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => current,
  );
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 60_000);
    return () => clearInterval(timer);
  }, []);
  return list;
}
