'use strict';

/**
 * Fork: recipe routes.
 *
 * POST /beacon-action/recipe-import  {url, id}  → { recipe } or { error }
 * GET  /beacon-recipe-image/<name>                 → stored recipe photo
 * POST /beacon-action/recipe-image-remove {name}   → { ok }
 *
 * All of them sit behind Beacon's paired-session gate.
 */

const fsp = require('fs/promises');
const path = require('path');
const {
  IMAGE_NAME,
  MAX_IMAGE_BYTES,
  imageExtension,
  importRecipeFromUrl,
  parseJsonLdTexts,
  parseRecipeBlocks,
  storeRecipeImage,
} = require('./recipe-import.cjs');
const { saveSharedRecipe } = require('./recipe-store.cjs');
const { createThumbs, removeThumb } = require('./recipe-thumbs.cjs');

/** "data:image/jpeg;base64,…" from the phone → a checked image buffer, or null. */
function photoFromDataUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_IMAGE_BYTES * 1.4) return null;
  const match = value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const buffer = Buffer.from(match[2], 'base64');
  const ext = imageExtension(buffer);
  return ext && buffer.length <= MAX_IMAGE_BYTES ? { buffer, ext } : null;
}

function plainPageUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString().slice(0, 2000) : '';
  } catch {
    return '';
  }
}

const thumbs = createThumbs();
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function imageDir(dataDir) {
  return path.join(dataDir, 'recipe-images');
}

async function handleRecipeHttp(req, res, { pathname, dataDir, collectBody }) {
  if (pathname === '/beacon-action/recipe-import') {
    if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
    let payload;
    try {
      payload = JSON.parse(((await collectBody(req, 16 * 1024)) || '{}').toString('utf8'));
    } catch {
      return send(res, 400, { error: 'bad_request' });
    }
    try {
      const recipe = await importRecipeFromUrl(payload && payload.url);
      const id = typeof payload.id === 'string' ? payload.id : '';
      const image = recipe.image ? await storeRecipeImage(recipe.image, imageDir(dataDir), id) : '';
      return send(res, 200, { recipe: { ...recipe, image: image ? `beacon-recipe-image/${image}` : '' } });
    } catch (err) {
      const code = err && err.code && /^[a-z_]+$/.test(err.code) ? err.code : 'fetch_failed';
      return send(res, 422, { error: code });
    }
  }

  // The phone's share sheet sends the recipe data from the page it is showing.
  if (pathname === '/beacon-action/recipe-share') {
    if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
    let payload;
    try {
      payload = JSON.parse(((await collectBody(req, 8 * 1024 * 1024)) || '{}').toString('utf8'));
    } catch {
      return send(res, 400, { error: 'bad_request', message: 'Beacon could not read what the phone sent.' });
    }
    const pageUrl = plainPageUrl(payload && payload.url);
    const recipe = parseRecipeBlocks(parseJsonLdTexts(payload && payload.jsonld), pageUrl);
    if (!recipe) {
      return send(res, 422, { error: 'no_recipe', message: 'No recipe found on this page. Try Text or Photo in Beacon.' });
    }
    const photo = photoFromDataUrl(payload.photo);
    const dir = imageDir(dataDir);
    const result = await saveSharedRecipe(dataDir, { ...recipe, image: undefined }, async (id) => {
      if (photo) {
        await fsp.mkdir(dir, { recursive: true });
        const name = `${id}.${photo.ext}`;
        await fsp.writeFile(path.join(dir, name), photo.buffer);
        return `beacon-recipe-image/${name}`;
      }
      const stored = recipe.image ? await storeRecipeImage(recipe.image, dir, id) : '';
      return stored ? `beacon-recipe-image/${stored}` : '';
    });
    return send(res, 200, {
      ok: true,
      id: result.id,
      updated: result.updated,
      message: `${result.updated ? 'Updated' : 'Saved'} ${recipe.name}`,
    });
  }

  if (pathname.startsWith('/beacon-recipe-image/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
    const name = decodeURIComponent(pathname.slice('/beacon-recipe-image/'.length));
    if (!IMAGE_NAME.test(name)) return send(res, 404, { error: 'not_found' });
    try {
      // ?w=480: the grids' copy. Falls back to the original when it can't be made, and then
      // browsers mustn't keep it under the small copy's address.
      const wantSmall = new URL(req.url, 'http://beacon.invalid').searchParams.has('w');
      const small = wantSmall ? await thumbs.thumbFor(dataDir, name) : '';
      const body = await fsp.readFile(small || path.join(imageDir(dataDir), name));
      res.writeHead(200, {
        'Content-Type': small ? TYPES.webp : TYPES[name.split('.').pop()],
        'Cache-Control': wantSmall && !small ? 'no-cache' : 'private, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      send(res, 404, { error: 'not_found' });
    }
    return undefined;
  }

  if (pathname === '/beacon-action/recipe-image-remove') {
    if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
    try {
      const payload = JSON.parse(((await collectBody(req, 4 * 1024)) || '{}').toString('utf8'));
      const name = String(payload.name || '').replace(/^beacon-recipe-image\//, '');
      if (!IMAGE_NAME.test(name)) return send(res, 400, { error: 'bad_request' });
      await fsp.rm(path.join(imageDir(dataDir), name), { force: true });
      await removeThumb(dataDir, name);
      return send(res, 200, { ok: true });
    } catch {
      return send(res, 400, { error: 'bad_request' });
    }
  }

  return send(res, 404, { error: 'not_found' });
}

function isRecipeRoute(pathname) {
  return pathname === '/beacon-action/recipe-import'
    || pathname === '/beacon-action/recipe-share'
    || pathname === '/beacon-action/recipe-image-remove'
    || pathname.startsWith('/beacon-recipe-image/');
}

module.exports = { handleRecipeHttp, isRecipeRoute };
