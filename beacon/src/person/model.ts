import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';

type Member = Pick<FamilyMember, 'id' | 'name' | 'calendar_entity' | 'additional_calendar_entities'>;
type Event = Pick<CalendarEvent, 'title' | 'calendarId'> & Pick<Partial<CalendarEvent>, 'description'>;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Names that count as this person in an event title: the full name and the first name. */
function namesFor(member: Member): string[] {
  const full = member.name.trim();
  const first = full.split(/\s+/)[0] ?? '';
  return [...new Set([full, first].filter((n) => n.length >= 2))];
}

/**
 * Fork: who an event is for travels in its description as one line,
 * "Who: Milo, Ivy" ("Vem:" works too). It syncs through Google Calendar
 * and anyone can type it on their phone.
 */
const WHO_LINE = /^[ \t]*(?:who|vem)[ \t]*:[ \t]*(.*)$/gim;

/** The names after "Who:" in a description, or '' when there is no such line. */
export function whoText(description: string | undefined): string {
  if (!description) return '';
  return [...description.matchAll(WHO_LINE)].map((m) => m[1]).join(', ');
}

/** The description without its "Who:" line, as the form shows it. */
export function stripWho(description: string | undefined): string {
  return (description ?? '').replace(WHO_LINE, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** The description with one "Who:" line at the end naming these people (none: no line). */
export function withWho(description: string | undefined, names: string[]): string {
  const body = stripWho(description);
  if (names.length === 0) return body;
  return `${body}${body ? '\n\n' : ''}Who: ${names.join(', ')}`;
}

/** Members an event names, in its title or its "Who:" line. */
export function namedPeople(title: string, description: string | undefined, members: Member[]): string[] {
  const text = `${title}\n${whoText(description)}`;
  return members.filter((m) => namesFor(m).some((n) => mentions(text, n))).map((m) => m.id);
}

/** True when `name` appears as a whole word in `text` (any case, Swedish letters included). */
export function mentions(text: string, name: string): boolean {
  return new RegExp(`(^|[^\\p{L}])${escape(name)}(?=$|[^\\p{L}])`, 'iu').test(text);
}

/**
 * Fork: who an event is for. A calendar linked to a person makes it theirs.
 * Otherwise a name in the title or the "Who:" line does ("Milo – Sam's birthday party", the
 * shape email import writes). An event naming nobody is for everyone.
 */
export function eventPeople(event: Event, members: Member[]): string[] | 'everyone' {
  const linked = members.filter((m) => (
    m.calendar_entity === event.calendarId || (m.additional_calendar_entities ?? []).includes(event.calendarId)
  ));
  const named = namedPeople(event.title, event.description, members);
  const ids = [...new Set([...linked.map((m) => m.id), ...named])];
  return ids.length > 0 ? ids : 'everyone';
}

/** The person's own events and the ones for everyone. */
export function isForPerson(event: Event, memberId: string, members: Member[]): boolean {
  const people = eventPeople(event, members);
  return people === 'everyone' || people.includes(memberId);
}

/** Events for a person, or all events when nobody is picked. */
export function filterForPerson<E extends Event>(events: E[], memberId: string | null, members: Member[]): E[] {
  if (!memberId) return events;
  return events.filter((e) => isForPerson(e, memberId, members));
}
