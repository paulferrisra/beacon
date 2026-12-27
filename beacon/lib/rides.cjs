'use strict';

/**
 * Fork: drop-off and pick-up. Who takes a child to an event ("there") and who
 * brings them home ("home"). Shared by the app and the server's reminders.
 *
 * Answers live on the hub (`fork-rides`), not in the event: Home Assistant
 * can't change a Google event in place, only delete and recreate it, and for
 * a repeating event that would take the whole series with it. "There: Robin"
 * and "Home: Ivy" lines ("Dit:", "Hem:") typed into an event are read too.
 *
 * A value is 'm:<member id>', 'bus', 'self', 'none' (no lift needed) or 't:<name>'.
 */
const { eventPeople, mentions, namesFor } = require('./who.cjs');

const LEGS = ['there', 'home'];
const LEG_LINE = {
  there: /^[ \t]*(?:there|dit)[ \t]*:[ \t]*(.+)$/im,
  home: /^[ \t]*(?:home|hem)[ \t]*:[ \t]*(.+)$/im,
};
const KEEP_DAYS = 14;
const MIN = 60_000;
/** Minutes around each leg when the driver can't be somewhere else. */
const BUSY = { there: [30, 15], home: [15, 30] };

function rideValue(value) {
  if (typeof value !== 'string') return undefined;
  if (value === 'bus' || value === 'self' || value === 'none') return value;
  const text = value.slice(2).trim().slice(0, 60);
  return /^[mt]:/.test(value) && text ? value.slice(0, 2) + text : undefined;
}

function legsOf(value) {
  const out = {};
  if (value && typeof value === 'object') {
    for (const leg of LEGS) {
      const v = rideValue(value[leg]);
      if (v) out[leg] = v;
    }
  }
  return out;
}

function normalizeRides(value) {
  const read = (part) => {
    const out = {};
    if (part && typeof part === 'object' && !Array.isArray(part)) {
      for (const [key, legs] of Object.entries(part)) {
        const clean = legsOf(legs);
        if (Object.keys(clean).length > 0) out[key] = clean;
      }
    }
    return out;
  };
  return { days: read(value?.days), usual: read(value?.usual) };
}

const base = (event) => `${event.calendarId}|${String(event.title || '').trim().toLowerCase()}`;

/** One event on one day. */
function dayKey(event) {
  return `${base(event)}|${Date.parse(event.start)}`;
}

/** The same event every week: football on Tuesdays and on Saturdays can differ. */
function usualKey(event) {
  const [y, m, d] = String(event.start).slice(0, 10).split('-').map(Number);
  return `${base(event)}|${new Date(Date.UTC(y, m - 1, d)).getUTCDay()}`;
}

/** Someone typed "There: Robin" in the event. */
function typedLegs(description, members) {
  const out = {};
  for (const leg of LEGS) {
    const text = String(description || '').match(LEG_LINE[leg])?.[1].trim();
    if (!text) continue;
    const member = members.find((m) => namesFor(m).some((n) => mentions(text, n)));
    if (member) out[leg] = `m:${member.id}`;
    else if (/^(?:bus|buss|bussen)$/i.test(text)) out[leg] = 'bus';
    else out[leg] = rideValue(`t:${text}`);
  }
  return out;
}

/** The answer for each leg: this day's, then what's typed in the event, then the usual. */
function ridesFor(event, rides, members) {
  return { ...rides.usual[usualKey(event)], ...typedLegs(event.description, members), ...rides.days[dayKey(event)] };
}

/** The children this event is for, when it's one that could need a lift. */
function rideKids(event, members) {
  if (event.allDay || !(Date.parse(event.end) > Date.parse(event.start))) return [];
  const people = eventPeople(event, members);
  if (people === 'everyone') return [];
  return members.filter((m) => m.role === 'child' && people.includes(m.id));
}

/** Legs nobody has answered. A parent who's going along is the lift. */
function missingLegs(event, rides, members) {
  if (rideKids(event, members).length === 0) return [];
  const people = eventPeople(event, members);
  if (members.some((m) => m.role === 'parent' && people.includes(m.id))) return [];
  const legs = ridesFor(event, rides, members);
  return LEGS.filter((leg) => !legs[leg]);
}

function legWindow(event, leg) {
  const at = Date.parse(leg === 'there' ? event.start : event.end);
  return [at - BUSY[leg][0] * MIN, at + BUSY[leg][1] * MIN];
}

/** What stops the driver: their own event at that time, or a lift to somewhere else. */
function clashFor(event, leg, rides, members, events) {
  const value = ridesFor(event, rides, members)[leg];
  if (!value?.startsWith('m:')) return null;
  const driver = value.slice(2);
  const [from, to] = legWindow(event, leg);
  const place = (e) => String(e.location || '').trim().toLowerCase();
  for (const other of events) {
    if (other.allDay || dayKey(other) === dayKey(event)) continue;
    const people = eventPeople(other, members);
    if (people !== 'everyone' && people.includes(driver)
      && Date.parse(other.start) < to && Date.parse(other.end) > from) return other;
    if (!place(other) || !place(event) || place(other) === place(event) || rideKids(other, members).length === 0) continue;
    const theirs = ridesFor(other, rides, members);
    if (LEGS.some((l) => {
      const [a, b] = legWindow(other, l);
      return theirs[l] === value && a < to && b > from;
    })) return other;
  }
  return null;
}

/** Save an answer, for this day or for every week. Old days are dropped. */
function withRides(rides, event, legs, every, now) {
  const clean = legsOf(legs);
  const days = Object.fromEntries(Object.entries(rides.days)
    .filter(([key]) => Number(key.slice(key.lastIndexOf('|') + 1)) > now - KEEP_DAYS * 24 * 60 * MIN));
  const usual = { ...rides.usual };
  delete days[dayKey(event)];
  if (every) {
    delete usual[usualKey(event)];
    if (Object.keys(clean).length > 0) usual[usualKey(event)] = clean;
    // A line typed in the event beats the usual, so what was just tapped is kept for this day too.
    if (LEGS.some((leg) => LEG_LINE[leg].test(event.description || '')) && Object.keys(clean).length > 0) days[dayKey(event)] = clean;
  } else if (Object.keys(clean).length > 0) {
    days[dayKey(event)] = clean;
  }
  return { days, usual };
}

module.exports = {
  LEGS, normalizeRides, dayKey, usualKey, ridesFor, rideKids, missingLegs, clashFor, withRides,
};
