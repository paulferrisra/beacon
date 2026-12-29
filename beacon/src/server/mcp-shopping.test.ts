import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error – server-only, no types
import { boughtBefore, createShoppingTools, SHOPPING_TOOLS } from '../../lib/shopping-mcp.cjs';
// @ts-expect-error – server-only, no types
import { createBeaconSdk, SDK_CATALOG } from '../../lib/mcp-code-mode.cjs';
// @ts-expect-error – server-only, no types
import { createWillys } from '../../lib/willys.cjs';
// @ts-expect-error – server-only, no types
import { localDayKey, addCalendarDays } from '../api/local-day-key.cjs';
// @ts-expect-error – test stand-in, no types
import { createFakeWillys } from '../../scripts/fake-willys.cjs';

const OAT = '100040001_ST';

describe('MCP shopping', () => {
  let dir: string;
  let fake: ReturnType<typeof createFakeWillys>;
  let willys: ReturnType<typeof createWillys>;
  let tools: ReturnType<typeof createShoppingTools>;
  const haRequest = vi.fn();
  const resolveHaList = vi.fn();

  const put = (name: string, value: unknown) => writeFile(join(dir, name), JSON.stringify(value));
  const get = async (name: string) => JSON.parse(await readFile(join(dir, name), 'utf8'));
  const call = (name: string, args: Record<string, unknown> = {}) => tools.call(name, args);
  const task = (id: string, summary: string, more = {}) => ({ id, summary, status: 'needs_action', listId: 'beacon-shopping', createdAt: '', ...more });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mcp-shopping-'));
    fake = createFakeWillys();
    await new Promise<void>((done) => { fake.server.listen(0, '127.0.0.1', done); });
    willys = createWillys({ file: join(dir, 'fork-private', 'willys.json'), base: `http://127.0.0.1:${(fake.server.address() as AddressInfo).port}` });
    haRequest.mockReset().mockResolvedValue({});
    resolveHaList.mockReset().mockImplementation(async (name: string) => {
      if (/packing|todo\./.test(name)) return name.startsWith('todo.') ? name : 'todo.packing';
      throw new Error(`No todo list matching "${name}"`);
    });
    tools = createShoppingTools({ dataDir: dir, haRequest, resolveHaList, willys });
    await put('beacon-local-tasks.json', [
      task('a', 'Milk, 6'), task('b', 'Bread'), task('c', 'bread', { status: 'completed', completedAt: 'then' }), task('d', 'Call Jamie', { listId: 'beacon-todo' }),
    ]);
  });
  afterEach(async () => {
    fake.server.closeAllConnections();
    fake.server.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("finds the list Beacon shops from, then Beacon's others, then Home Assistant's", async () => {
    for (const name of ['shopping', 'Grocery', 'Shopping List', 'beacon-shopping']) {
      expect((await call('beacon_get_list_items', { list_name: name })).items).toHaveLength(3);
    }
    expect((await call('beacon_get_list_items', { list_name: 'to-do' })).items).toEqual([{ uid: 'd', summary: 'Call Jamie', status: 'needs_action' }]);
    expect(haRequest).not.toHaveBeenCalled();
    haRequest.mockResolvedValue({ service_response: { 'todo.shopping_list': { items: [{ summary: 'Eggs' }] } } });
    expect((await call('beacon_get_list_items', { list_name: 'todo.shopping_list' })).items).toEqual([{ summary: 'Eggs' }]);
    // The app can shop from a Home Assistant list instead.
    await put('beacon-settings.json', { defaultGroceryList: 'todo.shopping_list' });
    expect((await call('beacon_get_list_items', { list_name: 'shopping' })).entity_id).toBe('todo.shopping_list');
    await expect(call('beacon_get_list_items', { list_name: 'nope' })).rejects.toThrow(/Beacon's own lists: To-Do, Shopping List/);
  });

  it("adds, changes, ticks and removes on Beacon's own list, and leaves the rest alone", async () => {
    await call('beacon_add_list_item', { list_name: 'shopping', item: ' Oats ' });
    await call('beacon_update_list_item', { list_name: 'shopping', item: 'milk, 6', text: 'Milk, 8' });
    await call('beacon_check_item', { list_name: 'shopping', item: 'Bread' });
    const [milk, bread, old, jamie, oats] = await get('beacon-local-tasks.json');
    expect(milk).toEqual(task('a', 'Milk, 8'));
    expect(bread).toMatchObject({ id: 'b', status: 'completed', completedAt: expect.any(String) });
    expect(old).toEqual(task('c', 'bread', { status: 'completed', completedAt: 'then' }));
    expect(jamie.listId).toBe('beacon-todo');
    expect(oats).toMatchObject({ summary: 'Oats', status: 'needs_action', listId: 'beacon-shopping' });
    await call('beacon_uncheck_item', { list_name: 'shopping', item: 'b' });
    expect((await get('beacon-local-tasks.json'))[1]).toEqual(task('b', 'Bread'));
    await call('beacon_remove_list_item', { list_name: 'shopping', item: 'a' });
    expect((await get('beacon-local-tasks.json')).map((t: { id: string }) => t.id)).toEqual(['b', 'c', 'd', oats.id]);
    await expect(call('beacon_remove_list_item', { list_name: 'shopping', item: 'Call Jamie' })).rejects.toThrow(/isn't on Shopping List/);
    expect((await stat(join(dir, 'beacon-local-tasks.json'))).mode & 0o777).toBe(0o600);
    expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('never writes over a list it cannot read', async () => {
    await writeFile(join(dir, 'beacon-local-tasks.json'), '[{"id":');
    await expect(call('beacon_add_list_item', { list_name: 'shopping', item: 'Oats' })).rejects.toThrow();
    expect(await readFile(join(dir, 'beacon-local-tasks.json'), 'utf8')).toBe('[{"id":');
  });

  it("changes and removes on Home Assistant's lists", async () => {
    await call('beacon_update_list_item', { list_name: 'packing', item: 'Socks', text: 'Socks, 4' });
    await call('beacon_remove_list_item', { list_name: 'packing', item: 'Socks, 4' });
    expect(haRequest.mock.calls).toEqual([
      ['POST', '/api/services/todo/update_item', { entity_id: 'todo.packing', item: 'Socks', rename: 'Socks, 4' }],
      ['POST', '/api/services/todo/remove_item', { entity_id: 'todo.packing', item: 'Socks, 4' }],
    ]);
  });

  it('gathers the list, notes, past shops and coming dinners', async () => {
    const today = localDayKey();
    const day = (n: number) => addCalendarDays(today, n);
    await call('beacon_set_shopping_note', { item: 'Milk', note: 'Oat, long-life. Stock up to 12.' });
    await call('beacon_set_shopping_note', { item: 'Bread', note: 'Rye' });
    await call('beacon_set_shopping_note', { item: 'bread', note: '' });
    await put('fork_shopping.json', {
      orders: [-21, -14, -7].map((n) => ({ date: day(n), items: [{ key: 'oat milk', name: 'Oat milk', qty: 6, product: { name: 'Havredryck', code: OAT } }] })),
      counts: { eggs: { n: 12, date: today }, tea: { n: 2, date: day(-5) } },
    });
    await put('fork_cookbook.json', { recipes: [{ id: 'r1', ingredients: ['For the sauce:', '2 dl oat milk'] }, { id: 'r2', ingredients: ['Rice'] }] });
    await put('beacon_meal_plans.json', [
      { date: day(1), meal_type: 'Dinner', name: 'Pasta', recipe_id: 'r1', id: 'x', extras: [{ name: 'Rice', recipe_id: 'r2' }] },
      { date: day(9), meal_type: 'Dinner', name: 'Later', id: 'y' },
      { date: day(-1), meal_type: 'Dinner', name: 'Yesterday', id: 'z' },
    ]);
    expect(await call('beacon_get_shopping')).toEqual({
      today,
      list: 'Shopping List',
      to_buy: [{ uid: 'a', text: 'Milk, 6' }, { uid: 'b', text: 'Bread' }],
      notes: [{ item: 'Milk', note: 'Oat, long-life. Stock up to 12.' }],
      amounts_set_in_app: [{ item: 'eggs', amount: 12 }],
      bought_before: [{
        name: 'Oat milk', last_bought: day(-7), times: 3, last_amount: 6, usual_amount: 6, unit: 'packs', about_every_days: 7, product: { name: 'Havredryck', code: OAT },
      }],
      dinners: [{ date: day(1), name: 'Pasta', ingredients: ['2 dl oat milk'] }, { date: day(1), name: 'Rice', ingredients: ['Rice'] }],
      willys: { saved: false, refused: false },
    });
  });

  it('works on a new hub with nothing saved', async () => {
    await rm(join(dir, 'beacon-local-tasks.json'));
    expect(await call('beacon_get_shopping')).toMatchObject({ to_buy: [], notes: [], bought_before: [], dinners: [] });
    expect(boughtBefore([{ date: 'soon' }, null], '2027-01-01')).toEqual([]);
  });

  it('searches several things at Willys, offers included', async () => {
    const { results } = await call('beacon_willys_search', { queries: ['havredryck', 'ägg'] });
    expect(results.map((r: { query: string }) => r.query)).toEqual(['havredryck', 'ägg']);
    expect(results[0].products[0]).toMatchObject({ code: OAT, offer: { deal: '4 för 50,00', needs: 4 } });
    await expect(call('beacon_willys_search', { queries: [] })).rejects.toThrow();
    fake.state.blocked = true;
    expect(await call('beacon_willys_search', { queries: ['ost'] })).toEqual({ success: false, error: expect.stringContaining('from Sweden') });
  });

  it('fills the basket only after a yes, and never leaks the login', async () => {
    const items = [{ code: OAT, qty: 8 }];
    expect(await call('beacon_willys_fill_basket', { items, confirmed: true })).toMatchObject({ success: false, error: expect.stringContaining('no Willys login') });
    await willys.saveLogin('199001010000', 'test-password');
    expect((await call('beacon_willys_fill_basket', { items })).success).toBe(false);
    expect((await call('beacon_willys_fill_basket', { items, confirmed: 'yes' })).success).toBe(false);
    expect(fake.state.posts).toEqual([]);
    expect(await call('beacon_willys_fill_basket', { items, confirmed: true })).toMatchObject({ success: true, in_basket: [OAT], missing: [] });
    expect(fake.state.cart.get(OAT)).toBe(8);
    const everything = JSON.stringify([await call('beacon_get_shopping'), await call('beacon_willys_search', { queries: ['ägg'] })]);
    expect(everything).not.toMatch(/test-password|199001010000/);
  });

  it('has every tool in Code Mode too', async () => {
    const asked: string[] = [];
    const sdk = createBeaconSdk({ dataDir: dir, handleTool: async (name: string) => { asked.push(name); } });
    for (const { name } of SHOPPING_TOOLS) {
      const entry = SDK_CATALOG.find((row: { tool?: string }) => row.tool === name);
      const [, domain, method] = entry.name.split('.');
      await sdk[domain][method]();
      expect(asked.at(-1)).toBe(name);
      expect(await readFile(join(__dirname, '../../lib/mcp-code-mode-worker.cjs'), 'utf8')).toContain(`['${domain}', '${method}']`);
    }
  });
});
