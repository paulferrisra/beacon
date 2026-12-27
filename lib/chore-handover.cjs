'use strict';

/**
 * Fork: a chore done by someone else for now. The chore itself keeps its
 * people; a handover only says who has it instead:
 *   { chore_id, from, to, day }
 * `from` is '' when someone claimed a chore that belongs to nobody.
 *
 * A daily chore moves for that chore day. A weekly one is a single job, so it
 * moves until the week ends, and a monthly one until the month ends. One-time chores are reassigned for good and never
 * stored here. Shared by the chart, voice, privileges and the MCP tools.
 */

const { choreWeekStart, frequencyOf, isRestDayFor, isScheduledOn } = require('./chore-due.cjs');

const HANDOVERS_KEY = 'beacon_chore_handovers';
const HANDOVERS_FILE = `${HANDOVERS_KEY}.json`;

function normalizeHandovers(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) => (
    entry
    && typeof entry.chore_id === 'string' && entry.chore_id !== ''
    && typeof entry.from === 'string'
    && typeof entry.to === 'string' && entry.to !== ''
    && entry.from !== entry.to
    && typeof entry.day === 'string' && entry.day !== ''
  ));
}

function isActive(handover, chore, choreDay, weekStartsOn) {
  if (!handover || !chore || handover.chore_id !== chore.id) return false;
  const frequency = frequencyOf(chore);
  if (frequency === 'once') return false;
  if (frequency === 'weekly') {
    return handover.day <= choreDay
      && choreWeekStart(handover.day, weekStartsOn) === choreWeekStart(choreDay, weekStartsOn);
  }
  if (frequency === 'monthly') {
    return handover.day <= choreDay && handover.day.slice(0, 7) === choreDay.slice(0, 7);
  }
  return handover.day === choreDay;
}

/** This chore's handovers on a chore day that still fit who it belongs to. */
function activeHandovers(chore, handovers, choreDay, weekStartsOn) {
  const people = Array.isArray(chore && chore.assigned_to) ? chore.assigned_to : [];
  return normalizeHandovers(handovers).filter((entry) => (
    isActive(entry, chore, choreDay, weekStartsOn)
    && (entry.from === '' ? people.length === 0 : people.includes(entry.from))
  ));
}

/** The chores as they stand on a chore day: `assigned_to` is who has each one now. */
function choresOnDay(chores, handovers, choreDay, weekStartsOn) {
  const list = Array.isArray(chores) ? chores : [];
  if (normalizeHandovers(handovers).length === 0) return list;
  return list.map((chore) => {
    const active = activeHandovers(chore, handovers, choreDay, weekStartsOn);
    if (active.length === 0) return chore;
    const owners = Array.isArray(chore.assigned_to) ? chore.assigned_to : [];
    // One pass from the owners, so two people swapping don't undo each other.
    const people = owners.length === 0
      ? active.map((entry) => entry.to)
      : owners.map((id) => active.find((entry) => entry.from === id)?.to ?? id);
    return { ...chore, assigned_to: [...new Set(people)] };
  });
}

/**
 * Streak helper. A day someone gave all their chores away is a day off, not a
 * miss. `chores` are the stored ones, before handovers.
 */
function isRestDayWithHandovers(chores, handovers, memberId, choreDay, weekStartsOn) {
  if (isRestDayFor(chores, memberId, choreDay)) return true;
  const own = (Array.isArray(chores) ? chores : []).filter((chore) => (
    chore && Array.isArray(chore.assigned_to) && chore.assigned_to.includes(memberId)
    && frequencyOf(chore) !== 'once' && frequencyOf(chore) !== 'monthly' && isScheduledOn(chore, choreDay)
  ));
  return own.length > 0 && own.every((chore) => (
    activeHandovers(chore, handovers, choreDay, weekStartsOn).some((entry) => entry.from === memberId)
  ));
}

/**
 * The handover list after `from` ('' for nobody) passes a chore to `to`.
 * Passing it on again keeps the original owner; giving it back clears it.
 */
function withHandover(handovers, { chore, from, to, choreDay, weekStartsOn }) {
  const list = normalizeHandovers(handovers);
  const active = activeHandovers(chore, list, choreDay, weekStartsOn);
  const received = active.find((entry) => entry.to === from);
  const owner = received ? received.from : from;
  const kept = list.filter((entry) => !(active.includes(entry) && entry.from === owner));
  if (to === owner) return kept;
  return [...kept, { chore_id: chore.id, from: owner, to, day: received ? received.day : choreDay }];
}

module.exports = {
  HANDOVERS_KEY,
  HANDOVERS_FILE,
  normalizeHandovers,
  activeHandovers,
  choresOnDay,
  isRestDayWithHandovers,
  withHandover,
};
