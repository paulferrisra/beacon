'use strict';

/**
 * Fork: small copies of recipe photos. Recipe sites send 1500 px photos and the kitchen frame
 * takes about 150 ms to unpack each one, so the grids ask for a 480 px copy instead.
 * Copies are made on first request and kept in DATA_DIR/recipe-thumbs. They can be deleted any time.
 *
 * Resizing uses sharp where it is installed (development) or the vipsthumbnail command (the
 * add-on image). With neither, callers get '' and serve the original.
 */
const fsp = require('fs/promises');
const path = require('path');
const { execFile } = require('child_process');

const THUMB_WIDTH = 480;
const QUALITY = 74;
const MAX_AT_ONCE = 2;

function thumbDir(dataDir) {
  return path.join(dataDir, 'recipe-thumbs');
}

function thumbPath(dataDir, name) {
  return path.join(thumbDir(dataDir), `${name}.${THUMB_WIDTH}.webp`);
}

function loadSharp() {
  try {
    return require('sharp');
  } catch {
    return null;
  }
}

async function resizeImage(source, target) {
  const sharp = loadSharp();
  if (sharp) {
    await sharp(source).rotate().resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(target);
    return;
  }
  await new Promise((resolve, reject) => {
    // "480x>" means this wide, any height, never enlarged.
    execFile('vipsthumbnail', [source, '--size', `${THUMB_WIDTH}x>`, '-o', `${target}[Q=${QUALITY},strip]`], { timeout: 20_000 }, (err) => (err ? reject(err) : resolve()));
  });
}

function createThumbs({ resize = resizeImage } = {}) {
  const making = new Map();
  const waiting = [];
  let active = 0;
  /** Set once resizing turns out not to be installed, so every photo doesn't try again. */
  let unavailable = false;

  async function slot(task) {
    if (active >= MAX_AT_ONCE) await new Promise((resolve) => waiting.push(resolve));
    active += 1;
    try {
      return await task();
    } finally {
      active -= 1;
      const next = waiting.shift();
      if (next) next();
    }
  }

  async function make(source, target) {
    // Written under another name first, so a half-made copy is never served.
    const temp = `${target.replace(/\.webp$/, '')}.${process.pid}.tmp.webp`;
    try {
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await resize(source, temp);
      await fsp.chmod(temp, 0o600);
      await fsp.rename(temp, target);
      return target;
    } catch (err) {
      if (err && err.code === 'ENOENT' && err.syscall && String(err.syscall).startsWith('spawn')) unavailable = true;
      await fsp.rm(temp, { force: true }).catch(() => {});
      return '';
    }
  }

  /** Path of the small copy, made if needed. '' when there isn't one. */
  async function thumbFor(dataDir, name) {
    const source = path.join(dataDir, 'recipe-images', name);
    const target = thumbPath(dataDir, name);
    const original = await fsp.stat(source).catch(() => null);
    if (!original) return '';
    const copy = await fsp.stat(target).catch(() => null);
    // A re-import replaces the photo under the same name.
    if (copy && copy.mtimeMs >= original.mtimeMs) return target;
    if (unavailable) return '';
    if (!making.has(target)) {
      making.set(target, slot(() => make(source, target)).finally(() => making.delete(target)));
    }
    return making.get(target);
  }

  return { thumbFor };
}

async function removeThumb(dataDir, name) {
  await fsp.rm(thumbPath(dataDir, name), { force: true }).catch(() => {});
}

module.exports = { createThumbs, removeThumb, thumbPath, THUMB_WIDTH };
