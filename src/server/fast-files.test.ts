// @vitest-environment node
import { mkdtemp, mkdir, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { createThumbs, removeThumb, thumbPath } = require('../../lib/recipe-thumbs.cjs');
const { handleRecipeHttp } = require('../../lib/recipe-http.cjs');
const { acceptsGzip, cacheControl, createStaticEncoder } = require('../../lib/static-files.cjs');

describe('small copies of recipe photos', () => {
  let dir = '';
  const name = 'br_abcdef123456.jpg';
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'beacon-thumbs-'));
    await mkdir(join(dir, 'recipe-images'));
    await writeFile(join(dir, 'recipe-images', name), await sharp({ create: { width: 1500, height: 1125, channels: 3, background: '#c63' } }).jpeg().toBuffer());
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('makes a 480 px copy and leaves the original alone', async () => {
    const before = await readFile(join(dir, 'recipe-images', name));
    const file = await createThumbs().thumbFor(dir, name);
    expect(await sharp(file).metadata()).toMatchObject({ format: 'webp', width: 480, height: 360 });
    expect(await readFile(join(dir, 'recipe-images', name))).toEqual(before);
    expect(await readdir(join(dir, 'recipe-thumbs'))).toHaveLength(1);
  });

  it('makes each copy once, and again when the photo is replaced', async () => {
    const resize = vi.fn(async (_: string, target: string) => writeFile(target, 'x'));
    const { thumbFor } = createThumbs({ resize });
    await Promise.all([thumbFor(dir, name), thumbFor(dir, name)]);
    await thumbFor(dir, name);
    expect(resize).toHaveBeenCalledTimes(1);
    const later = new Date((await stat(thumbPath(dir, name))).mtimeMs + 5000);
    await utimes(join(dir, 'recipe-images', name), later, later);
    await thumbFor(dir, name);
    expect(resize).toHaveBeenCalledTimes(2);
  });

  it('serves the copy for ?w=480, and never lets a stand-in original be kept', async () => {
    const get = async (file: string, query: string) => {
      const out: { status?: number; headers?: Record<string, string>; body?: Buffer } = {};
      const res = { writeHead: (status: number, headers: Record<string, string>) => { Object.assign(out, { status, headers }); }, end: (body: Buffer) => { out.body = body; } };
      const pathname = `/beacon-recipe-image/${file}`;
      await handleRecipeHttp({ method: 'GET', url: pathname + query }, res, { pathname, dataDir: dir });
      return out;
    };
    const small = await get(name, '?w=480');
    expect(small.headers).toMatchObject({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=604800' });
    expect((await sharp(small.body).metadata()).width).toBe(480);
    expect((await sharp((await get(name, '')).body).metadata()).width).toBe(1500);
    const broken = 'br_broken000000.jpg';
    await writeFile(join(dir, 'recipe-images', broken), 'not a photo');
    expect((await get(broken, '?w=480')).headers).toMatchObject({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-cache' });
  });

  it('gives nothing when resizing fails or the photo is gone, and cleans up', async () => {
    const { thumbFor } = createThumbs({ resize: async () => { throw new Error('bad photo'); } });
    expect(await thumbFor(dir, name)).toBe('');
    expect(await thumbFor(dir, 'br_missing00000.jpg')).toBe('');
    expect(await readdir(join(dir, 'recipe-thumbs'))).toEqual([]);
    await removeThumb(dir, name);
  });
});

describe('built app files', () => {
  it('keeps only hashed files that exist', () => {
    expect(cacheControl('/assets/index-BqA2UdX8.js', true)).toContain('immutable');
    expect(cacheControl('/assets/index-BqA2UdX8.js', false)).toBe('no-cache');
    expect(cacheControl('/index.html', true)).toBe('no-cache');
    expect(cacheControl('/manifest.json', true)).toBe('no-cache');
  });

  it('compresses text for browsers that take it, and not photos', async () => {
    const encode = createStaticEncoder();
    const data = Buffer.from('a'.repeat(5000));
    const file = { data, ext: '.js', filePath: '/a.js', tag: '1' };
    const zipped = await encode({ ...file, acceptEncoding: 'gzip, deflate' });
    expect(zipped.headers['Content-Encoding']).toBe('gzip');
    expect(gunzipSync(zipped.body)).toEqual(data);
    expect((await encode({ ...file, acceptEncoding: '' })).body).toBe(data);
    expect((await encode({ ...file, ext: '.png', acceptEncoding: 'gzip' })).headers).toEqual({});
    const changed = await encode({ ...file, data: Buffer.from('b'.repeat(5000)), tag: '2', acceptEncoding: 'gzip' });
    expect(gunzipSync(changed.body).toString()[0]).toBe('b');
    expect(acceptsGzip('gzip;q=0')).toBe(false);
  });
});
