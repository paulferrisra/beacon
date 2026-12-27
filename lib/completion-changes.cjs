'use strict';

/**
 * Fork: ticks saved one by one. Screens used to send the whole completion list,
 * so a failed, late or simultaneous save dropped someone else's tick.
 *
 * POST /beacon-data/beacon_completions/changes { changes: [{ op, entry }] }
 * `add` puts a completion in (or replaces the same one), `remove` takes it out.
 * Sending the same changes twice does no harm, so a screen can retry.
 */

const fs = require('fs/promises');
const path = require('path');
const { applyCompletionChanges } = require('./completion-list.cjs');
const { atomicWriteJson } = require('./family-pins.cjs');

const COMPLETIONS_FILE = 'beacon_completions.json';
const CHANGES_PATH = '/beacon-data/beacon_completions/changes';

function isChange(change) {
  const entry = change && change.entry;
  return !!entry && typeof entry === 'object' && !Array.isArray(entry)
    && (change.op === 'add' || change.op === 'remove')
    && typeof entry.chore_id === 'string' && entry.chore_id !== ''
    && typeof entry.member_id === 'string'
    && typeof entry.completed_at === 'string' && !Number.isNaN(Date.parse(entry.completed_at));
}

let last = Promise.resolve();
/** One write to the completions file at a time. */
function inTurn(work) {
  const result = last.then(work);
  last = result.catch(() => {});
  return result;
}

function saveCompletionChanges(dataDir, changes) {
  return inTurn(async () => {
    const file = path.join(dataDir, COMPLETIONS_FILE);
    let list = [];
    try {
      list = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (err) {
      // Anything but a missing file is an error: starting again from nothing would lose the lot.
      if (err.code !== 'ENOENT') throw err;
    }
    if (!Array.isArray(list)) throw new Error('completions are not a list');
    await atomicWriteJson(file, applyCompletionChanges(list, changes));
  });
}

async function handleCompletionChanges(req, res, { dataDir, collectBody }) {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
  let changes;
  try {
    ({ changes } = JSON.parse((await collectBody(req) || '{}').toString('utf8')));
  } catch {
    return send(400, { error: 'Invalid JSON' });
  }
  if (!Array.isArray(changes) || !changes.every(isChange)) return send(400, { error: 'Invalid changes' });
  try {
    await saveCompletionChanges(dataDir, changes);
    return send(200, { ok: true });
  } catch (err) {
    return send(500, { error: err.message });
  }
}

module.exports = { CHANGES_PATH, inTurn, saveCompletionChanges, handleCompletionChanges };
