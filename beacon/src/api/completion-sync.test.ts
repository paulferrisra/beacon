import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCompletionChanges } from '../../lib/completion-list.cjs';
import { FamilyStore } from './family';
import { flushCompletionChanges } from './completion-sync';

type Row = { chore_id: string; member_id: string; completed_at: string };

/** A hub that can be offline, or slow to save. */
let hub: { rows: Row[]; online: boolean; saveMs: number; status: number };
const chore = (id: string) => ({ id, name: id, assigned_to: ['milo', 'ivy'], frequency: 'once', value_cents: 100 });
const ticks = () => hub.rows.map((r) => `${r.chore_id}:${r.member_id}`).sort();

beforeEach(() => {
  localStorage.clear();
  hub = { rows: [], online: true, saveMs: 0, status: 200 };
  window.__BEACON_CONFIG__ = {} as typeof window.__BEACON_CONFIG__;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!hub.online) throw new Error('offline');
    const u = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (init?.method && hub.saveMs) await new Promise((r) => setTimeout(r, hub.saveMs));
    if (u.endsWith('/beacon_completions/changes')) {
      if (hub.status !== 200) return new Response('{}', { status: hub.status });
      hub.rows = applyCompletionChanges(hub.rows, body.changes) as Row[];
      return new Response('{"ok":true}');
    }
    if (u.endsWith('/beacon_completions')) {
      if (init?.method === 'PUT') { hub.rows = body; return new Response('{"ok":true}'); }
      return new Response(JSON.stringify(hub.rows));
    }
    if (u.endsWith('/beacon_chores')) return new Response(JSON.stringify([chore('lego'), chore('bath')]));
    return new Response('null');
  }));
  localStorage.setItem('beacon_chores', JSON.stringify([chore('lego'), chore('bath')]));
});
afterEach(async () => {
  hub.online = true;
  hub.status = 200;
  await flushCompletionChanges();
  delete window.__BEACON_CONFIG__;
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('ticks reach the hub (fork)', () => {
  it('keeps a tick made while the hub was offline, and saves it later', async () => {
    const store = new FamilyStore();
    hub.online = false;
    await store.completeChore('lego', 'milo');
    hub.online = true;
    // The next read must not wipe it.
    expect((await store.getCompletions()).map((c) => c.chore_id)).toEqual(['lego']);
    await store.completeChore('bath', 'milo');
    await flushCompletionChanges();
    expect(ticks()).toEqual(['bath:milo', 'lego:milo']);
  });

  it('keeps every tick when they come faster than the hub saves', async () => {
    const store = new FamilyStore();
    hub.saveMs = 40;
    await store.completeChore('lego', 'milo');
    await store.completeChore('lego', 'ivy');
    await store.completeChore('bath', 'milo');
    await flushCompletionChanges();
    expect(ticks()).toEqual(['bath:milo', 'lego:ivy', 'lego:milo']);
  });

  it("doesn't undo another screen's tick with an old copy of the list", async () => {
    const store = new FamilyStore();
    await store.getCompletions();
    hub.online = false;
    await store.completeChore('lego', 'milo');
    hub.rows = [{ chore_id: 'bath', member_id: 'ivy', completed_at: new Date().toISOString() }];
    hub.online = true;
    await flushCompletionChanges();
    expect(ticks()).toEqual(['bath:ivy', 'lego:milo']);
  });

  it('unticks for good', async () => {
    const store = new FamilyStore();
    await store.completeChore('lego', 'milo');
    await store.uncompleteChore('lego', 'milo');
    await flushCompletionChanges();
    expect(ticks()).toEqual([]);
    expect(await store.getCompletions()).toEqual([]);
  });

  it('does not save up ticks from a screen that is not paired', async () => {
    const store = new FamilyStore();
    hub.status = 401;
    await store.completeChore('lego', 'milo');
    await flushCompletionChanges();
    hub.status = 200;
    await flushCompletionChanges();
    expect(ticks()).toEqual([]);
  });
});
