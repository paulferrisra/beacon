'use strict';

/**
 * Fork: Willys (willys.se) for the shopping draft – product search, filling
 * the basket, and past orders. There's no official API; this makes the same
 * calls the shop's own website makes. The calls and the login format were
 * worked out by ErikHellman/willys-agent, ErikHellman/hemkop-cli and
 * oscarthroedsson/willys-mcp (all MIT).
 *
 * The login is typed in Settings and kept in its own file on the hub, readable
 * by the hub alone. It's never sent back to a browser or written to a log.
 * Beacon never checks out: a person pays on Willys.
 */
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');

const BASE = 'https://www.willys.se';
const TIMEOUT_MS = 20_000;
const MAX_ITEMS = 100;
/** Past orders read in one go; the app asks again for the rest. */
const ORDERS_AT_ONCE = 20;
const CODE = /^\d{6,12}_(?:ST|KG)$/;
const IMAGE = /^https:\/\/assets\.axfood\.se\//;

/** codes: no_login, bad_login, unreachable (also how Willys looks from outside Sweden), failed, bad_request */
class WillysError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** How the website's login form scrambles each field. */
function scramble(text) {
  const iv = crypto.randomBytes(16);
  const salt = crypto.randomBytes(16);
  const key = Array.from({ length: 16 }, () => crypto.randomInt(10)).join('');
  const cipher = crypto.createCipheriv('aes-128-cbc', crypto.pbkdf2Sync(key, salt, 1000, 16, 'sha1'), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]).toString('base64');
  return { key, value: Buffer.from(`${iv.toString('hex')}::${salt.toString('hex')}::${body}`).toString('base64') };
}

/** Personnummer as Willys wants it, 12 digits; or a 16-digit Willys Plus number. Null when it's neither. */
function willysUser(input, year = new Date().getFullYear()) {
  const raw = String(input ?? '').trim();
  if (!/^[\d\s+-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 || digits.length === 16) return digits;
  if (digits.length !== 10) return null;
  // A "+" means they're over 100. Otherwise the latest century that isn't in the future.
  let century = Math.floor(year / 100);
  if (Number(digits.slice(0, 2)) > year % 100) century -= 1;
  if (raw.includes('+')) century -= 1;
  return `${century}${digits}`;
}

const swedishDay = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date(ms));

const text = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * The offer on a product now, or null. The words are Willys' own: "2 för",
 * "30,00". Field names from recorded answers in jimmystridh/willys-mcp (MIT).
 */
function offerFrom(row, now = Date.now()) {
  const promo = (Array.isArray(row?.potentialPromotions) ? row.potentialPromotions : [])
    .find((p) => p && typeof p === 'object' && !(typeof p.validUntil === 'number' && p.validUntil < now));
  if (!promo) return null;
  const condition = text(promo.conditionLabel, 80);
  const reward = text(promo.rewardLabel, 40) || text(promo.cartLabel, 40);
  const needs = Number(promo.qualifyingCount);
  const many = Number.isInteger(needs) && needs > 1;
  const deal = (many ? [condition, reward].filter(Boolean).join(' ') : [reward, condition].filter(Boolean).join(', ')) || text(promo.price?.formattedValue, 40);
  if (!deal) return null;
  const limit = text(promo.redeemLimitLabel, 60);
  const compare = text(promo.comparePrice, 40);
  return {
    deal,
    ...(many ? { needs } : {}),
    ...(limit ? { limit } : {}),
    ...(compare ? { compare } : {}),
    ...(promo.campaignType === 'LOYALTY' ? { members: true } : {}),
    ...(typeof promo.validUntil === 'number' ? { until: swedishDay(promo.validUntil) } : {}),
  };
}

function productFrom(row) {
  const code = text(row?.code, 20);
  const name = text(row?.name);
  if (!CODE.test(code) || !name) return null;
  const image = text(row.thumbnail?.url || row.image?.url, 500);
  const compare = text(row.comparePrice, 40);
  const unit = text(row.comparePriceUnit, 10);
  const offer = offerFrom(row);
  return {
    code,
    name,
    detail: text(row.productLine2) || [text(row.manufacturer), text(row.displayVolume)].filter(Boolean).join(', '),
    price: text(row.price, 40),
    ...(IMAGE.test(image) ? { image } : {}),
    ...(compare ? { compare: unit ? `${compare}/${unit}` : compare } : {}),
    ...(offer ? { offer } : {}),
    ...(row.outOfStock === true || row.online === false ? { out: true } : {}),
  };
}

const pieces = (row) => {
  const n = Number(row?.pickQuantity ?? row?.quantity);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** One past order, or null when it was cancelled or has nothing to learn from. */
function orderFrom(number, detail) {
  if (!detail || detail.cancelled === true) return null;
  const date = [detail.requestedDeliveryFormattedDate, detail.estimatedDeliveryFormattedDate]
    .map((d) => text(d, 10)).find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    ?? [detail.estimatedDelivery, detail.orderDate].filter((ms) => typeof ms === 'number' && ms > 0)
      .map(swedishDay)[0];
  if (!date) return null;
  const items = [];
  for (const rows of Object.values(detail.categoryOrderedDeliveredProducts || {})) {
    for (const row of Array.isArray(rows) ? rows : []) {
      const product = productFrom(row);
      // Carrier bags aren't groceries.
      if (!product || /kasse\b/i.test(product.name) || pieces(row) === 0) continue;
      items.push({ code: product.code, name: product.name, detail: product.detail, qty: pieces(row) });
    }
  }
  return items.length > 0 ? { number, date, items } : null;
}

/** deps: file (where the login is kept), fetch, base (tests). */
function createWillys({ file, fetch: get = globalThis.fetch, base = BASE }) {
  let cookies = new Map();
  let csrf = null;
  let signedIn = false;
  let queue = Promise.resolve();

  function reset() {
    cookies = new Map();
    csrf = null;
    signedIn = false;
  }

  async function login() {
    try {
      const row = JSON.parse(await fsp.readFile(file, 'utf8'));
      return typeof row?.username === 'string' && typeof row?.password === 'string' ? row : null;
    } catch {
      return null;
    }
  }

  async function store(row) {
    await fsp.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(row), { mode: 0o600 });
    await fsp.rename(tmp, file);
  }

  async function request(route, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (cookies.size > 0) headers.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (method !== 'GET' && csrf) headers['X-CSRF-TOKEN'] = csrf;
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try {
      // Redirects aren't followed, so the login can't be sent anywhere else.
      res = await get(`${base}${route}`, {
        method, headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new WillysError('unreachable');
    }
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0];
      const at = pair.indexOf('=');
      if (at > 0) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
    const raw = await res.text().catch(() => '');
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { /* a page, not data */ }
    return { status: res.status, ok: res.status >= 200 && res.status < 300, data };
  }

  async function freshToken() {
    const res = await request('/axfood/rest/csrf-token');
    if (res.status >= 400 && res.status < 500) throw new WillysError('unreachable');
    if (typeof res.data !== 'string') throw new WillysError('failed');
    csrf = res.data;
  }

  async function open() {
    if (csrf) return;
    const first = await request('/api/config');
    // Before there's any login, a refusal is about where we're calling from.
    if (first.status === 403 || first.status === 451) throw new WillysError('unreachable');
    await freshToken();
  }

  async function signInWith({ username, password }) {
    reset();
    await open();
    const user = scramble(username);
    const pass = scramble(password);
    const res = await request('/login', {
      method: 'POST',
      body: { j_username: user.value, j_username_key: user.key, j_password: pass.value, j_password_key: pass.key, j_remember_me: true },
    });
    if (res.status === 400 || res.status === 401) throw new WillysError('bad_login');
    if (res.status === 403) throw new WillysError('unreachable');
    if (res.status >= 400) throw new WillysError('failed');
    await freshToken();
    const who = await request('/axfood/rest/customer');
    const uid = text(who.data?.uid);
    if (who.status >= 500) throw new WillysError('failed');
    if (!who.ok || !uid || uid === 'anonymous') throw new WillysError('bad_login');
    signedIn = true;
  }

  async function signIn() {
    if (signedIn) return;
    const row = await login();
    if (!row) throw new WillysError('no_login');
    // Asking again with a refused password could lock the account.
    if (row.refused) throw new WillysError('bad_login');
    try {
      await signInWith(row);
    } catch (err) {
      reset();
      if (err.code === 'bad_login') await store({ ...row, refused: true });
      throw err;
    }
  }

  /** A call that needs the account. Signs in again once when the session has run out. */
  async function asCustomer(route, options) {
    await signIn();
    let res = await request(route, options);
    if (res.status === 401 || res.status === 403) {
      signedIn = false;
      await signIn();
      res = await request(route, options);
    }
    if (!res.ok || !res.data) throw new WillysError('failed');
    return res.data;
  }

  // One at a time: they share a session.
  const inTurn = (job) => (...args) => {
    const run = queue.then(() => job(...args));
    queue = run.catch(() => {});
    return run;
  };

  const inBasket = (cart) => new Map((Array.isArray(cart?.products) ? cart.products : []).map((row) => [row?.code, pieces(row)]));

  return {
    /** Never the login itself, only whether there is one. */
    async status() {
      const row = await login();
      return { saved: !!row, refused: row?.refused === true };
    },

    /** Checked with Willys first. Kept unchecked when Willys can't be reached. */
    saveLogin: inTurn(async (username, password) => {
      const user = willysUser(username);
      if (!user || typeof password !== 'string' || !password || password.length > 200) throw new WillysError('bad_request');
      const row = { username: user, password };
      let checked = true;
      try {
        await signInWith(row);
      } catch (err) {
        reset();
        if (err.code !== 'unreachable') throw err;
        checked = false;
      }
      await store(row);
      return { checked };
    }),

    forget: inTurn(async () => {
      reset();
      await fsp.rm(file, { force: true });
    }),

    search: inTurn(async (query) => {
      const q = text(query, 80);
      if (!q) throw new WillysError('bad_request');
      await open();
      const res = await request(`/search?${new URLSearchParams({ q, page: '0', size: '20' })}`);
      if (res.status === 403) { reset(); throw new WillysError('unreachable'); }
      if (!res.ok || !Array.isArray(res.data?.results)) throw new WillysError('failed');
      return res.data.results.map(productFrom).filter(Boolean);
    }),

    /**
     * Brings the basket up to these amounts. What's in it already counts, so
     * sending the same draft twice adds nothing.
     */
    fillBasket: inTurn(async (rows) => {
      const wanted = new Map();
      for (const row of Array.isArray(rows) ? rows : []) {
        const qty = Math.ceil(Number(row?.qty));
        if (!CODE.test(row?.code) || !(qty > 0 && qty < 100)) throw new WillysError('bad_request');
        wanted.set(row.code, (wanted.get(row.code) ?? 0) + qty);
      }
      if (wanted.size === 0 || wanted.size > MAX_ITEMS) throw new WillysError('bad_request');
      const before = inBasket(await asCustomer('/axfood/rest/cart'));
      const products = [...wanted].filter(([code, qty]) => (before.get(code) ?? 0) < qty).map(([code, qty]) => ({
        productCodePost: code, qty, pickUnit: 'pieces', hideDiscountToolTip: false, noReplacementFlag: false,
      }));
      if (products.length > 0) {
        // An answer that's lost or refused is settled by reading the basket back.
        await asCustomer('/axfood/rest/cart/addProducts', { method: 'POST', body: { products } })
          .catch((err) => { if (err.code === 'bad_login' || err.code === 'no_login') throw err; });
      }
      const cart = await asCustomer('/axfood/rest/cart');
      const after = inBasket(cart);
      return {
        inBasket: [...wanted].filter(([code, qty]) => (after.get(code) ?? 0) >= qty).map(([code]) => code),
        missing: [...wanted].filter(([code, qty]) => (after.get(code) ?? 0) < qty).map(([code]) => code),
        total: text(cart.totalPrice, 40),
      };
    }),

    /** Delivered orders the app doesn't have yet, newest first. */
    orders: inTurn(async (known) => {
      const skip = new Set(Array.isArray(known) ? known.map(String) : []);
      const list = await asCustomer('/axfood/rest/account/orders');
      const numbers = (Array.isArray(list) ? list : list.orders ?? [])
        .map((row) => String(row?.orderNumber ?? row?.code ?? ''))
        .filter((n) => /^[\w-]{1,40}$/.test(n) && !skip.has(n));
      const orders = [];
      const ignored = [];
      for (const number of numbers.slice(0, ORDERS_AT_ONCE)) {
        const order = orderFrom(number, await asCustomer(`/axfood/rest/orderdata?q=${encodeURIComponent(number)}`));
        if (order) orders.push(order); else ignored.push(number);
      }
      return { orders, ignored, more: numbers.length > ORDERS_AT_ONCE };
    }),
  };
}

module.exports = { createWillys, WillysError, willysUser, scramble };
