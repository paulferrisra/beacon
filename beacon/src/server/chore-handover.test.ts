import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { choresOnDay, isRestDayWithHandovers, withHandover } from '../../lib/chore-handover.cjs';
import { listStoredChores } from '../../lib/chores-left.cjs';
import { completeStoredChore } from '../../lib/complete-chore.cjs';

// 2026-07-06 is a Monday.
const MON = '2026-07-06';
const TUE = '2026-07-07';
const daily = { id: 'read', name: 'Read', assigned_to: ['milo'], frequency: 'daily', value_cents: 100 };
const weekly = { ...daily, id: 'bins', name: 'Bins', frequency: 'weekly' };
const open = { ...daily, id: 'plants', name: 'Plants', assigned_to: [] as string[] };
const hand = (chore: typeof daily, from: string, to: string, list: unknown = [], choreDay = MON) => (
  withHandover(list, { chore, from, to, choreDay, weekStartsOn: 1 })
);
const who = (chore: typeof daily, list: unknown, day = MON) => choresOnDay([chore], list, day, 1)[0].assigned_to;

describe('chore handovers', () => {
  it('moves a daily chore for that day only', () => {
    const list = hand(daily, 'milo', 'ivy');
    expect(who(daily, list)).toEqual(['ivy']);
    expect(who(daily, list, TUE)).toEqual(['milo']);
  });

  it('moves a weekly chore until the week ends', () => {
    const list = hand(weekly, 'milo', 'ivy');
    expect(who(weekly, list, '2026-07-12')).toEqual(['ivy']);
    expect(who(weekly, list, '2026-07-13')).toEqual(['milo']);
    expect(who(weekly, list, '2026-07-05')).toEqual(['milo']);
  });

  it('gives an open chore to whoever claims it, then opens it again', () => {
    const list = hand(open, '', 'ivy');
    expect(who(open, list)).toEqual(['ivy']);
    expect(who(open, list, TUE)).toEqual([]);
  });

  it('keeps the owner when passed on, and clears when given back', () => {
    const passed = hand(daily, 'ivy', 'robin', hand(daily, 'milo', 'ivy'));
    expect(passed).toEqual([{ chore_id: 'read', from: 'milo', to: 'robin', day: MON }]);
    expect(hand(daily, 'robin', 'milo', passed)).toEqual([]);
  });

  it('keeps both people right when a shared chore moves more than once', () => {
    const shared = { ...daily, assigned_to: ['milo', 'ivy'] };
    let list = hand(shared, 'milo', 'robin');
    list = hand(shared, 'ivy', 'milo', list);
    list = hand(shared, 'robin', 'jamie', list);
    expect(who(shared, list)).toEqual(['jamie', 'milo']);
  });

  it('counts a day with every chore handed over as a day off for the streak', () => {
    const list = hand(daily, 'milo', 'ivy');
    expect(isRestDayWithHandovers([daily], list, 'milo', MON, 1)).toBe(true);
    expect(isRestDayWithHandovers([daily], list, 'milo', TUE, 1)).toBe(false);
    expect(isRestDayWithHandovers([daily, weekly], list, 'milo', MON, 1)).toBe(false);
  });

  let dir = '';
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

  it('voice follows the handover', async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'handover-'));
    const write = (name: string, data: unknown) => writeFile(path.join(dir, name), JSON.stringify(data));
    await write('beacon_family_members.json', [{ id: 'milo', name: 'Milo', role: 'child' }, { id: 'ivy', name: 'Ivy', role: 'child' }]);
    await write('beacon_chores.json', [daily]);
    await write('beacon_chore_handovers.json', hand(daily, 'milo', 'ivy'));
    const deps = { dataDir: dir, now: () => new Date('2026-07-06T12:00:00Z'), timeZone: 'UTC', resetTime: null, weekStartsOn: 1 };
    const left = await listStoredChores(deps, '');
    expect(left.left.map((entry: { member_id: string }) => entry.member_id)).toEqual(['ivy']);
    const result = await completeStoredChore(deps, { chore: 'read' });
    expect(result.body.member_name).toBe('Ivy');
    expect(JSON.parse(await readFile(path.join(dir, 'beacon_completions.json'), 'utf8'))[0].member_id).toBe('ivy');
  });
});
