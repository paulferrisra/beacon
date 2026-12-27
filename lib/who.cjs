'use strict';

/**
 * Fork: who a calendar event is for. Shared by the app (src/person/model.ts)
 * and the server's lift reminders (lib/rides.cjs).
 */

const WHO_LINE = /^[ \t]*(?:who|vem)[ \t]*:[ \t]*(.*)$/gim;

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Names that count as this person in an event title: the full name and the first name. */
function namesFor(member) {
  const full = String(member.name || '').trim();
  const first = full.split(/\s+/)[0] || '';
  return [...new Set([full, first].filter((n) => n.length >= 2))];
}

/** True when `name` appears as a whole word in `text` (any case, Swedish letters included). */
function mentions(text, name) {
  return new RegExp(`(^|[^\\p{L}])${escape(name)}(?=$|[^\\p{L}])`, 'iu').test(text);
}

/** The names after "Who:" in a description, or '' when there is no such line. */
function whoText(description) {
  if (!description) return '';
  return [...String(description).matchAll(WHO_LINE)].map((m) => m[1]).join(', ');
}

/** Ids of the members an event names, in its title or its "Who:" line. */
function namedPeople(title, description, members) {
  const text = `${title}\n${whoText(description)}`;
  return members.filter((m) => namesFor(m).some((n) => mentions(text, n))).map((m) => m.id);
}

/** Member ids the event is for, or 'everyone'. */
function eventPeople(event, members) {
  const linked = members.filter((m) => (
    m.calendar_entity === event.calendarId || (m.additional_calendar_entities || []).includes(event.calendarId)
  ));
  const named = namedPeople(event.title, event.description, members);
  const ids = [...new Set([...linked.map((m) => m.id), ...named])];
  return ids.length > 0 ? ids : 'everyone';
}

module.exports = { WHO_LINE, namesFor, mentions, whoText, namedPeople, eventPeople };
