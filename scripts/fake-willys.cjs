'use strict';

/**
 * Fork: a stand-in for willys.se with made-up data, for the tests and for
 * trying the shopping draft from outside Sweden. `node scripts/fake-willys.cjs`
 * listens on 3178; it accepts personnummer 199001010000 with "test-password".
 */
const crypto = require('node:crypto');
const http = require('node:http');

const PRODUCTS = [
  { code: '101233933_ST', name: 'Mellanmjölk 1,5%', manufacturer: 'Garant', productLine2: 'GARANT, 1,5l', price: '19,50 kr' },
  { code: '101205823_ST', name: 'Ägg Frigående Inomhus 15p', manufacturer: 'Garant', productLine2: 'GARANT, 15p', price: '39,90 kr' },
  { code: '100126409_KG', name: 'Banan Eko Klass 1', manufacturer: 'Chiquita', productLine2: 'Colombia, ca 180g', price: '26,90 kr' },
  { code: '100020001_ST', name: 'Tomatsoppa', manufacturer: 'Garant', productLine2: 'GARANT, 500g', price: '21,00 kr', outOfStock: true },
  { code: '100030001_ST', name: 'Pappkasse', manufacturer: 'Willys', productLine2: 'WILLYS', price: '7,00 kr' },
  { code: '100040001_ST', name: 'Havredryck Lång Hållbarhet', manufacturer: 'Garant', productLine2: 'GARANT, 1l', price: '17,90 kr', comparePrice: '17,90 kr', comparePriceUnit: 'l', potentialPromotions: [
    { conditionLabel: '4 för', rewardLabel: '50,00', qualifyingCount: 4, redeemLimitLabel: 'Max 2 köp', campaignType: 'LOYALTY', comparePrice: '12,50 kr', validUntil: Date.parse('2099-01-03T22:59:59Z') },
  ] },
];
const row = (code, n) => ({ ...PRODUCTS.find((p) => p.code === code), quantity: code.endsWith('_KG') ? n * 180 : n, pickQuantity: n, pickUnit: { code: 'pieces' } });

function read({ value, key }) {
  const [iv, salt, body] = Buffer.from(value, 'base64').toString().split('::');
  const d = crypto.createDecipheriv('aes-128-cbc', crypto.pbkdf2Sync(key, Buffer.from(salt, 'hex'), 1000, 16, 'sha1'), Buffer.from(iv, 'hex'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString();
}

function createFakeWillys({ user = '199001010000', password = 'test-password' } = {}) {
  const state = { cart: new Map(), logins: 0, posts: [], blocked: false, sessions: new Set(), refuse: new Set(), orders: {
    1001: { date: '2026-12-14', rows: [row('101233933_ST', 2), row('101205823_ST', 1), row('100030001_ST', 1)] },
    1002: { date: '2026-12-21', rows: [row('101233933_ST', 2), row('100126409_KG', 6)] },
    1003: { date: '2026-12-22', cancelled: true, rows: [row('101233933_ST', 9)] },
  } };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const send = (status, data, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
      const session = /JSESSIONID=(\w+)/.exec(req.headers.cookie || '')?.[1];
      const known = state.sessions.has(session);
      if (state.blocked) return send(403, { error: 'blocked' });
      if (url.pathname === '/api/config') return send(200, {}, { 'Set-Cookie': `JSESSIONID=${crypto.randomBytes(8).toString('hex')}; Path=/; HttpOnly` });
      if (url.pathname === '/axfood/rest/csrf-token') return send(200, 'token-1');
      if (req.method === 'POST' && req.headers['x-csrf-token'] !== 'token-1') return send(403, {});
      if (url.pathname === '/search') {
        const q = (url.searchParams.get('q') || '').toLowerCase();
        return send(200, { results: PRODUCTS.filter((p) => p.name.toLowerCase().includes(q.slice(0, 4))) });
      }
      if (url.pathname === '/login') {
        state.logins += 1;
        const b = JSON.parse(raw);
        const ok = read({ value: b.j_username, key: b.j_username_key }) === user && read({ value: b.j_password, key: b.j_password_key }) === password;
        if (ok) state.sessions.add(session);
        return ok ? send(200, { login_successful: 'true' }) : send(401, {});
      }
      if (url.pathname === '/axfood/rest/customer') return send(200, { uid: known ? user : 'anonymous' });
      if (!known) return send(401, {});
      if (url.pathname === '/axfood/rest/cart/addProducts') {
        const { products } = JSON.parse(raw);
        state.posts.push(products);
        for (const p of products) if (!state.refuse.has(p.productCodePost)) state.cart.set(p.productCodePost, p.qty);
        return send(200, {});
      }
      if (url.pathname === '/axfood/rest/cart') {
        return send(200, { products: [...state.cart].map(([code, n]) => ({ code, quantity: code.endsWith('_KG') ? n * 180 : n, pickQuantity: n })), totalPrice: '104,30 kr' });
      }
      if (url.pathname === '/axfood/rest/account/orders') return send(200, Object.keys(state.orders).reverse().map((orderNumber) => ({ orderNumber })));
      if (url.pathname === '/axfood/rest/orderdata') {
        const o = state.orders[url.searchParams.get('q')];
        return send(200, { cancelled: o.cancelled === true, requestedDeliveryFormattedDate: o.date, categoryOrderedDeliveredProducts: { Mat: o.rows } });
      }
      return send(404, {});
    });
  });
  return { server, state };
}

module.exports = { createFakeWillys };

if (require.main === module) {
  createFakeWillys().server.listen(3178, '127.0.0.1', () => console.log('Fake Willys on http://127.0.0.1:3178'));
}
