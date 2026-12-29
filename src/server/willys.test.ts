import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error – server-only, no types
import { createWillys, willysUser } from '../../lib/willys.cjs';
// @ts-expect-error – test stand-in, no types
import { createFakeWillys } from '../../scripts/fake-willys.cjs';

const USER = '199001010000';
const PASSWORD = 'test-password';
const MILK = '101233933_ST';
const EGGS = '101205823_ST';

describe('Willys', () => {
  let dir: string;
  let file: string;
  let fake: ReturnType<typeof createFakeWillys>;
  let willys: ReturnType<typeof createWillys>;
  let base: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'willys-'));
    file = join(dir, 'fork-private', 'willys.json');
    fake = createFakeWillys();
    await new Promise<void>((done) => { fake.server.listen(0, '127.0.0.1', done); });
    base = `http://127.0.0.1:${(fake.server.address() as AddressInfo).port}`;
    willys = createWillys({ file, base });
  });
  afterEach(async () => {
    fake.server.closeAllConnections();
    fake.server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const code = (job: Promise<unknown>) => job.then(() => 'ok', (err: { code?: string }) => err.code);

  it('takes a personnummer in any usual form', () => {
    expect(willysUser('19900101-0000')).toBe(USER);
    expect(willysUser('900101-0000', 2027)).toBe(USER);
    expect(willysUser('150101-0000', 2027)).toBe('201501010000');
    expect(willysUser('150101+0000', 2027)).toBe('191501010000');
    expect(willysUser('1234 5678 1234 5678')).toBe('1234567812345678');
    expect(willysUser('robin@example.com')).toBeNull();
    expect(willysUser('123')).toBeNull();
  });

  it('keeps the login in a file only the hub can read, and never hands it back', async () => {
    expect(await willys.status()).toEqual({ saved: false, refused: false });
    expect(await willys.saveLogin('900101-0000', PASSWORD)).toEqual({ checked: true });
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect((await stat(join(dir, 'fork-private'))).mode & 0o777).toBe(0o700);
    expect(await willys.status()).toEqual({ saved: true, refused: false });
    await willys.forget();
    expect(await willys.status()).toEqual({ saved: false, refused: false });
    expect(await code(willys.orders([]))).toBe('no_login');
  });

  it("doesn't save a wrong password, and stops trying one that's been refused", async () => {
    expect(await code(willys.saveLogin(USER, 'wrong'))).toBe('bad_login');
    expect((await willys.status()).saved).toBe(false);
    // Saved while out of reach, wrong once in Sweden.
    fake.state.blocked = true;
    expect(await willys.saveLogin(USER, 'wrong')).toEqual({ checked: false });
    expect(await code(willys.search('mjölk'))).toBe('unreachable');
    fake.state.blocked = false;
    fake.state.logins = 0;
    expect(await code(willys.orders([]))).toBe('bad_login');
    expect(await code(willys.orders([]))).toBe('bad_login');
    expect(fake.state.logins).toBe(1);
    expect(await willys.status()).toEqual({ saved: true, refused: true });
  });

  it('searches without signing in', async () => {
    expect(await willys.search('mjölk')).toEqual([{ code: MILK, name: 'Mellanmjölk 1,5%', detail: 'GARANT, 1,5l', price: '19,50 kr' }]);
    expect(fake.state.logins).toBe(0);
  });

  it('passes on the offer, but not one that has ended', async () => {
    const milk = { code: '100040001_ST', name: 'Havredryck Lång Hållbarhet', detail: 'GARANT, 1l', price: '17,90 kr', compare: '17,90 kr/l' };
    expect(await willys.search('havredryck')).toEqual([{
      ...milk, offer: { deal: '4 för 50,00', needs: 4, limit: 'Max 2 köp', compare: '12,50 kr', members: true, until: '2099-01-03' },
    }]);
    const answer = (potentialPromotions: unknown) => createWillys({ file, fetch: async (url: string) => new Response(JSON.stringify(
      url.includes('/search') ? { results: [{ code: MILK, name: 'Mjölk', price: '19,50 kr', potentialPromotions }] } : url.includes('csrf') ? 'token' : {},
    )) });
    const offer = async (promos: unknown) => (await answer(promos).search('mjölk'))[0].offer;
    expect(await offer([{ conditionLabel: '2 för', rewardLabel: '30,00', validUntil: 1000 }])).toBeUndefined();
    expect(await offer([{ conditionLabel: 'Spara 8,00 kr/st', rewardLabel: '16,90/st', qualifyingCount: 1 }])).toEqual({ deal: '16,90/st, Spara 8,00 kr/st' });
    expect(await offer([null, {}])).toBeUndefined();
    expect(await offer('odd')).toBeUndefined();
  });

  it('brings the basket up to what is wanted, once', async () => {
    await willys.saveLogin(USER, PASSWORD);
    fake.state.cart.set(MILK, 1);
    const items = [{ code: MILK, qty: 2 }, { code: EGGS, qty: 1 }];
    expect(await willys.fillBasket(items)).toEqual({ inBasket: [MILK, EGGS], missing: [], total: '104,30 kr' });
    expect([...fake.state.cart]).toEqual([[MILK, 2], [EGGS, 1]]);
    await willys.fillBasket(items);
    expect(fake.state.posts).toHaveLength(1);
    // More in the basket than asked for is left alone.
    fake.state.cart.set(MILK, 5);
    await willys.fillBasket(items);
    expect(fake.state.cart.get(MILK)).toBe(5);
  });

  it('says what Willys left out, and refuses nonsense', async () => {
    await willys.saveLogin(USER, PASSWORD);
    fake.state.refuse.add(EGGS);
    expect((await willys.fillBasket([{ code: MILK, qty: 1 }, { code: EGGS, qty: 1 }])).missing).toEqual([EGGS]);
    expect(await code(willys.fillBasket([{ code: '../x', qty: 1 }]))).toBe('bad_request');
    expect(await code(willys.fillBasket([{ code: MILK, qty: 0 }]))).toBe('bad_request');
    expect(await code(willys.fillBasket([]))).toBe('bad_request');
  });

  it('signs in again when the session runs out, and after a restart', async () => {
    await willys.saveLogin(USER, PASSWORD);
    fake.state.sessions.clear();
    expect((await willys.fillBasket([{ code: MILK, qty: 1 }])).inBasket).toEqual([MILK]);
    expect(fake.state.logins).toBe(2);
    expect((await createWillys({ file, base }).orders([])).orders).toHaveLength(2);
  });

  it('reads past orders, skipping carrier bags, cancelled ones and ones it has', async () => {
    await willys.saveLogin(USER, PASSWORD);
    const { orders, ignored, more } = await willys.orders(['1002']);
    expect(orders).toEqual([{ number: '1001', date: '2026-12-14', items: [
      { code: MILK, name: 'Mellanmjölk 1,5%', detail: 'GARANT, 1,5l', qty: 2 },
      { code: EGGS, name: 'Ägg Frigående Inomhus 15p', detail: 'GARANT, 15p', qty: 1 },
    ] }]);
    expect(ignored).toEqual(['1003']);
    expect(more).toBe(false);
    expect(await readFile(file, 'utf8')).toContain(PASSWORD);
  });
});
