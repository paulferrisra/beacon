'use strict';

/**
 * Fork: compression and caching for the built app. Vite puts a content hash in every
 * /assets/ name, so those never change and browsers may keep them (which also lets them keep
 * the compiled script). Everything else is checked with the server each time.
 */
const zlib = require('zlib');
const { promisify } = require('util');

const gzip = promisify(zlib.gzip);
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest']);
const HASHED = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/;
const MIN_BYTES = 1024;

function acceptsGzip(header) {
  return String(header || '').split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';').map((item) => item.trim());
    return name === 'gzip' && !params.some((item) => /^q=0(\.0*)?$/.test(item));
  });
}

/** `served` is false when index.html stands in for a missing file: that must never be kept. */
function cacheControl(requestPath, served) {
  return served && HASHED.test(requestPath) ? 'public, max-age=31536000, immutable' : 'no-cache';
}

function createStaticEncoder() {
  const cache = new Map();

  /** Body and headers for one file. `tag` changes whenever the file does. */
  return async function encode({ data, ext, filePath, tag, acceptEncoding }) {
    if (!COMPRESSIBLE.has(ext) || data.length < MIN_BYTES) return { body: data, headers: {} };
    const headers = { Vary: 'Accept-Encoding' };
    if (!acceptsGzip(acceptEncoding)) return { body: data, headers };
    let entry = cache.get(filePath);
    if (!entry || entry.tag !== tag) {
      entry = { tag, body: gzip(data) };
      cache.set(filePath, entry);
      entry.body.catch(() => cache.delete(filePath));
    }
    return { body: await entry.body, headers: { ...headers, 'Content-Encoding': 'gzip' } };
  };
}

module.exports = { acceptsGzip, cacheControl, createStaticEncoder };
