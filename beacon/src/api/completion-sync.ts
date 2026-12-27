/**
 * Fork: ticks go to the hub one change at a time, not as the whole list.
 * Each waits in localStorage until the hub has it, so a dropped connection or
 * a hub restart can't lose it, and two screens can't overwrite each other.
 */
import { applyCompletionChanges, type CompletionChange } from '../../lib/completion-list.cjs';
import type { ChoreCompletion } from '../types/family';
import { getIngressBasePath, isAddOn } from '../utils/ha-env';
import { loadData, loadDataSync } from './beacon-store';
import { sharedWrite } from './shared-read';

const LIST_KEY = 'beacon_completions';
const WAITING_KEY = 'beacon_completion_changes';
const RETRY_MS = 15_000;
const TIMEOUT_MS = 10_000;

type Change = CompletionChange<ChoreCompletion> & { id: string };

function waiting(): Change[] {
  const list = loadDataSync<unknown>(WAITING_KEY, []);
  return Array.isArray(list) ? list as Change[] : [];
}

function setWaiting(changes: Change[]): void {
  try {
    if (changes.length > 0) localStorage.setItem(WAITING_KEY, JSON.stringify(changes));
    else localStorage.removeItem(WAITING_KEY);
  } catch { /* localStorage unavailable */ }
}

export function readCompletionsSync(): ChoreCompletion[] {
  return applyCompletionChanges(loadDataSync<ChoreCompletion[]>(LIST_KEY, []), waiting());
}

/** The hub's list plus anything it hasn't got yet. */
export async function readCompletions(): Promise<ChoreCompletion[]> {
  // Taken before the read too: a change can land while an older answer is on its way.
  const before = waiting();
  if (before.length > 0) void flushCompletionChanges();
  const list = await loadData<ChoreCompletion[]>(LIST_KEY, []);
  return applyCompletionChanges(list, [...before, ...waiting()]);
}

export function changeCompletions(changes: CompletionChange<ChoreCompletion>[]): void {
  if (changes.length === 0) return;
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(applyCompletionChanges(readCompletionsSync(), changes)));
  } catch { /* localStorage unavailable */ }
  if (!isAddOn()) return;
  setWaiting([...waiting(), ...changes.map((change) => ({ ...change, id: crypto.getRandomValues(new Uint32Array(2)).join('-') }))]);
  void flushCompletionChanges();
}

let sending: Promise<void> | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Send what's waiting. Resolves once everything is saved, or the hub can't be reached. */
export function flushCompletionChanges(): Promise<void> {
  sending ??= send().finally(() => { sending = null; });
  return sending;
}

async function send(): Promise<void> {
  clearTimeout(retry);
  while (isAddOn()) {
    const batch = waiting();
    if (batch.length === 0) return;
    const url = `${getIngressBasePath()}/beacon-data/${LIST_KEY}`;
    const status = await sharedWrite(() => post(`${url}/changes`, batch), url);
    // 400: the hub can't use it. 401 and 403: this screen isn't paired, so its ticks aren't the family's.
    if (status !== 200 && status !== 400 && status !== 401 && status !== 403) {
      retry = setTimeout(() => { void flushCompletionChanges(); }, RETRY_MS);
      return;
    }
    const sent = new Set(batch.map((change) => change.id));
    setWaiting(waiting().filter((change) => !sent.has(change.id)));
  }
}

async function post(url: string, batch: Change[]): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes: batch.map(({ op, entry }) => ({ op, entry })) }),
      signal: controller.signal,
    });
    return res.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

// Ticks left over from before a reload, or from while the network was down.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushCompletionChanges(); });
  setTimeout(() => { void flushCompletionChanges(); }, 3_000);
}
