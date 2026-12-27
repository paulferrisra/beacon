import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleCompletionChanges } from '../../lib/completion-changes.cjs';

const tick = (chore_id: string, member_id = 'milo') => ({ chore_id, member_id, completed_at: '2026-03-09T18:00:00.000Z' });
const add = (chore: string, member?: string) => ({ op: 'add', entry: tick(chore, member) });

let dir: string;
let server: http.Server;
let url: string;
const file = () => join(dir, 'beacon_completions.json');
const saved = async () => JSON.parse(await readFile(file(), 'utf8'));
const send = async (changes: unknown) => (await fetch(url, { method: 'POST', body: JSON.stringify({ changes }) })).status;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'beacon-ticks-'));
  const collectBody = async (req: AsyncIterable<Buffer>) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part);
    return Buffer.concat(parts);
  };
  server = http.createServer((req, res) => { void handleCompletionChanges(req, res, { dataDir: dir, collectBody: collectBody as never }); });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterEach(() => { server.close(); });

describe('completion changes endpoint (fork)', () => {
  it('keeps every tick when screens save at the same moment', async () => {
    const names = Array.from({ length: 20 }, (_, i) => `c${i}`);
    expect(await Promise.all(names.map((name) => send([add(name)])))).toEqual(names.map(() => 200));
    expect((await saved()).map((row: { chore_id: string }) => row.chore_id).sort()).toEqual([...names].sort());
  });

  it('can be sent the same change twice, and takes ticks out', async () => {
    await send([add('lego'), add('bath')]);
    await send([add('lego')]);
    expect(await saved()).toHaveLength(2);
    await send([{ op: 'remove', entry: tick('lego') }, { op: 'remove', entry: tick('never-there') }]);
    expect(await saved()).toEqual([tick('bath')]);
  });

  it('refuses nonsense and never starts over from a damaged file', async () => {
    expect(await send('x')).toBe(400);
    expect(await send([{ op: 'add', entry: { chore_id: 'lego' } }])).toBe(400);
    await writeFile(file(), '[{"chore_id":');
    expect(await send([add('lego')])).toBe(500);
    expect(await readFile(file(), 'utf8')).toBe('[{"chore_id":');
  });
});
