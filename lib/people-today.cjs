'use strict';
/**
 * Fork: who got home or left, for the front door card and the People page. Reads Home
 * Assistant's history for the person.* entities picked in Settings and
 * returns only name, home or out, and when that last flipped. Zones, GPS
 * and other attributes never leave the server.
 */

const PERSON_ID = /^person\.[a-z0-9_]+$/;
const WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_PEOPLE = 8;
const MAX_MOVES = 4;

function peopleFromSettings(settings) {
  const home = settings && settings.homeControl && typeof settings.homeControl === 'object' ? settings.homeControl : {};
  const list = Array.isArray(home.people) ? home.people : [];
  return [...new Set(list.filter((id) => typeof id === 'string' && PERSON_ID.test(id)))].slice(0, MAX_PEOPLE);
}

function isHome(state) {
  if (!state || typeof state.state !== 'string') return null;
  if (state.state === 'home') return true;
  if (state.state === 'unknown' || state.state === 'unavailable' || state.state === '') return null;
  return false;
}

/**
 * history: HA /api/history/period response (one list per entity, oldest first).
 * Returns id → { home, changedAt, moves } where changedAt is the last home↔out
 * flip and moves the last few flips, oldest first (home/out and time only).
 */
function movementsFromHistory(history) {
  const out = new Map();
  if (!Array.isArray(history)) return out;
  for (const list of history) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const id = list[0] && list[0].entity_id;
    if (typeof id !== 'string') continue;
    let prev = null;
    let changedAt = null;
    const moves = [];
    for (const state of list) {
      const now = isHome(state);
      if (now === null) continue;
      if (prev !== null && now !== prev) {
        changedAt = typeof state.last_changed === 'string' ? state.last_changed : null;
        if (changedAt) moves.push({ home: now, at: changedAt });
      }
      prev = now;
    }
    out.set(id, { home: prev, changedAt, moves: moves.slice(-MAX_MOVES) });
  }
  return out;
}

function nameOf(state, id) {
  const name = state && state.attributes && typeof state.attributes.friendly_name === 'string'
    ? state.attributes.friendly_name.trim()
    : '';
  return (name || id.slice('person.'.length).replace(/_/g, ' ')).slice(0, 40);
}

async function peopleToday({ settings, haRequest, now = Date.now() }) {
  const ids = peopleFromSettings(settings);
  if (ids.length === 0) return [];
  const start = new Date(now - WINDOW_MS).toISOString();
  const [history, ...states] = await Promise.all([
    haRequest('GET', `/api/history/period/${encodeURIComponent(start)}?filter_entity_id=${ids.join(',')}&minimal_response&no_attributes`)
      .then((r) => (r.status === 200 ? r.data : []), () => []),
    ...ids.map((id) => haRequest('GET', `/api/states/${id}`).then((r) => (r.status === 200 ? r.data : null), () => null)),
  ]);
  const moves = movementsFromHistory(history);
  return ids.map((id, i) => {
    const move = moves.get(id);
    const current = isHome(states[i]);
    return {
      id,
      name: nameOf(states[i], id),
      home: current ?? (move ? move.home : null),
      changedAt: move ? move.changedAt : null,
      moves: move ? move.moves : [],
    };
  });
}

module.exports = { movementsFromHistory, peopleFromSettings, peopleToday };
