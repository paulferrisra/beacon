'use strict';

/**
 * Fork: import a recipe from a web page.
 *
 * Most recipe sites (Serious Eats, NYT Cooking, BBC Good Food, ICA, Arla…)
 * embed schema.org Recipe data as JSON-LD for search engines. We fetch the
 * page on the server, read that data, and hand the browser a plain recipe.
 * No AI and no cost.
 *
 * The fetch runs on the family's network, so it must not become a way to
 * reach the router or Home Assistant: only http(s) on ports 80/443, every
 * address the name resolves to must be public, the connection is pinned to
 * the address we checked (no DNS rebinding), redirects are re-checked, and
 * the response is capped in size and time.
 */

const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');

const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 4;
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// ---------------------------------------------------------------------------
// Address checks
// ---------------------------------------------------------------------------

function ipv4Parts(ip) {
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? parts : null;
}

/** True for loopback, private, link-local, CGNAT, multicast and other non-public ranges. */
function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ipv4Parts(ip);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // multicast and reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    if (/^f[cd]/.test(lower)) return true; // unique local
    if (/^fe[89ab]/.test(lower)) return true; // link-local
    if (/^ff/.test(lower)) return true; // multicast
    if (lower.startsWith('64:ff9b:')) return true; // NAT64 can reach IPv4 private space
    return false;
  }
  return true;
}

/** Throws unless the URL is plain http(s) to a normal port with no credentials. */
function checkUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw importError('bad_url');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw importError('bad_url');
  if (url.username || url.password) throw importError('bad_url');
  if (url.port && url.port !== '80' && url.port !== '443') throw importError('bad_url');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw importError('blocked_host');
  }
  if (net.isIP(host) && isPrivateAddress(host)) throw importError('blocked_host');
  return url;
}

function importError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

/** dns.lookup that refuses names resolving to any private address. */
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
      return callback(importError('blocked_host'));
    }
    const first = addresses[0];
    if (options && options.all) return callback(null, addresses);
    return callback(null, first.address, first.family);
  });
}

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------

function fetchOnce(url, lookup, accept = 'text/html,application/xhtml+xml', maxBytes = MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, {
      method: 'GET',
      lookup,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
        'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
      },
      timeout: TIMEOUT_MS,
    }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        resolve({ redirect: new URL(res.headers.location, url).toString() });
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        reject(importError(status === 401 || status === 403 ? 'blocked_by_site' : 'fetch_failed'));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(importError('too_large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({
        buffer: Buffer.concat(chunks),
        contentType: String(res.headers['content-type'] || ''),
        finalUrl: url.toString(),
      }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(importError('timeout')));
    req.on('error', (err) => reject(err && err.code && String(err.code).startsWith('E') ? importError('fetch_failed') : err));
    req.end();
  });
}

async function fetchPage(rawUrl, { lookup = safeLookup, fetcher = fetchOnce, accept, maxBytes } = {}) {
  let url = checkUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const result = await fetcher(url, lookup, accept, maxBytes);
    if (result.redirect) {
      url = checkUrl(result.redirect);
      continue;
    }
    return result;
  }
  throw importError('fetch_failed');
}

// ---------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', times: '×' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, code.toLowerCase()) ? ENTITIES[code.toLowerCase()] : match;
  });
}

/** Plain text: no tags, entities decoded (twice – some sites double-encode), whitespace tidied. */
function clean(value) {
  if (value == null) return '';
  const text = decodeEntities(decodeEntities(String(value).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')));
  return text.replace(/\s+/g, ' ').trim();
}

function jsonLdBlocks(html) {
  const out = [];
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) {
    const raw = match[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '').trim();
    try {
      out.push(JSON.parse(raw));
    } catch {
      // Some sites leave control characters in strings.
      try { out.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' '))); } catch { /* skip */ }
    }
  }
  return out;
}

function isRecipeType(node) {
  const type = node && node['@type'];
  return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
}

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipe(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (isRecipeType(node)) return node;
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement']) {
    if (node[key]) {
      const found = findRecipe(node[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/** ISO 8601 duration (PT1H15M, P0DT0H45M) to minutes. */
function durationMinutes(value) {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return null;
  const minutes = (Number(m[1] || 0) * 24 * 60) + (Number(m[2] || 0) * 60) + Number(m[3] || 0) + Math.round(Number(m[4] || 0) / 60);
  return minutes > 0 ? Math.round(minutes) : null;
}

function firstImage(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = firstImage(item);
      if (url) return url;
    }
    return '';
  }
  if (typeof value === 'object') return firstImage(value.url || value.contentUrl || '');
  return '';
}

function yieldText(value) {
  if (Array.isArray(value)) {
    // Often ["4", "4 servings"]: keep the most descriptive.
    const texts = value.map(clean).filter(Boolean);
    return texts.sort((a, b) => b.length - a.length)[0] || '';
  }
  if (typeof value === 'number') return String(value);
  return clean(value);
}

function authorName(value) {
  if (!value) return '';
  if (typeof value === 'string') return clean(value);
  if (Array.isArray(value)) return value.map(authorName).filter(Boolean).join(', ');
  if (typeof value === 'object') return clean(value.name);
  return '';
}

/** recipeInstructions can be a string, HowToStep[], HowToSection[] or a mix. */
function steps(value, section) {
  const out = [];
  const push = (text, sectionName) => {
    const cleaned = clean(text);
    if (cleaned) out.push(sectionName ? { section: sectionName, text: cleaned } : { text: cleaned });
  };
  if (!value) return out;
  if (typeof value === 'string') {
    const parts = value.split(/\n+|(?:<\/p>|<br\s*\/?>)+/i).map((part) => part.trim()).filter(Boolean);
    for (const part of parts) push(part, section);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) out.push(...steps(item, section));
    return out;
  }
  if (typeof value === 'object') {
    const type = value['@type'];
    if (type === 'HowToSection' || (Array.isArray(type) && type.includes('HowToSection'))) {
      return steps(value.itemListElement, clean(value.name) || section);
    }
    if (value.itemListElement) return steps(value.itemListElement, section);
    push(value.text || value.name || '', section);
  }
  return out;
}

function list(value) {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map(clean).filter(Boolean);
}

function siteName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** The recipe in a page's JSON-LD blocks (parsed objects), or null. */
function parseRecipeBlocks(blocks, pageUrl) {
  let node = null;
  for (const block of blocks) {
    node = findRecipe(block);
    if (node) break;
  }
  if (!node) return null;
  const ingredients = list(node.recipeIngredient || node.ingredients);
  const method = steps(node.recipeInstructions);
  const name = clean(node.name);
  if (!name || (ingredients.length === 0 && method.length === 0)) return null;
  const image = firstImage(node.image);
  const total = durationMinutes(node.totalTime)
    || ((durationMinutes(node.prepTime) || 0) + (durationMinutes(node.cookTime) || 0))
    || null;
  return {
    name: name.slice(0, 200),
    description: clean(node.description).slice(0, 600),
    image: /^https:\/\//.test(image) ? image : '',
    sourceUrl: pageUrl,
    sourceName: siteName(pageUrl),
    author: authorName(node.author).slice(0, 120),
    servings: yieldText(node.recipeYield).slice(0, 60),
    totalMinutes: total,
    ingredients: ingredients.slice(0, 120).map((item) => item.slice(0, 300)),
    steps: method.slice(0, 80).map((step) => ({ ...step, text: step.text.slice(0, 2000) })),
  };
}

/** The recipe on a page, or null when the page has no recipe data. */
function parseRecipeHtml(html, pageUrl) {
  return parseRecipeBlocks(jsonLdBlocks(html), pageUrl);
}

/** JSON-LD script texts (as a phone's share sheet sends them) → parsed blocks. */
function parseJsonLdTexts(texts) {
  const out = [];
  for (const raw of Array.isArray(texts) ? texts.slice(0, 30) : []) {
    if (typeof raw !== 'string' || raw.length > 500_000) continue;
    try {
      out.push(JSON.parse(raw));
    } catch {
      try { out.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' '))); } catch { /* skip */ }
    }
  }
  return out;
}

async function importRecipeFromUrl(rawUrl, deps) {
  const page = await fetchPage(rawUrl, deps);
  const recipe = parseRecipeHtml((page.buffer || Buffer.from(page.body || '')).toString('utf8'), page.finalUrl);
  if (!recipe) throw importError('no_recipe');
  return recipe;
}

// ---------------------------------------------------------------------------
// Recipe photos, kept on the hub so the frame never needs the internet
// ---------------------------------------------------------------------------

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_NAME = /^[a-z0-9_-]{6,64}\.(jpg|png|webp)$/;

function imageExtension(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/** Download a recipe photo into dir. Returns the stored file name, or '' if it isn't a usable image. */
async function storeRecipeImage(imageUrl, dir, id, deps = {}) {
  if (!imageUrl || !/^[a-z0-9_-]{6,60}$/.test(id)) return '';
  try {
    const result = await fetchPage(imageUrl, { ...deps, accept: 'image/webp,image/jpeg,image/png', maxBytes: MAX_IMAGE_BYTES });
    const ext = imageExtension(result.buffer);
    if (!ext) return '';
    const fsp = require('fs/promises');
    const path = require('path');
    await fsp.mkdir(dir, { recursive: true });
    const name = `${id}.${ext}`;
    await fsp.writeFile(path.join(dir, name), result.buffer);
    return name;
  } catch {
    return '';
  }
}

module.exports = {
  MAX_IMAGE_BYTES,
  IMAGE_NAME,
  imageExtension,
  storeRecipeImage,
  checkUrl,
  isPrivateAddress,
  parseRecipeBlocks,
  parseJsonLdTexts,
  fetchPage,
  parseRecipeHtml,
  durationMinutes,
  importRecipeFromUrl,
};
