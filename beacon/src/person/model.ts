import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';

type Member = Pick<FamilyMember, 'id' | 'name' | 'calendar_entity' | 'additional_calendar_entities'>;
type Event = Pick<CalendarEvent, 'title' | 'calendarId'>;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Names that count as this person in an event title: the full name and the first name. */
function namesFor(member: Member): string[] {
  const full = member.name.trim();
  const first = full.split(/\s+/)[0] ?? '';
  return [...new Set([full, first].filter((n) => n.length >= 2))];
}

/** True when `name` appears as a whole word in `text` (any case, Swedish letters included). */
export function mentions(text: string, name: string): boolean {
  return new RegExp(`(^|[^\\p{L}])${escape(name)}(?=$|[^\\p{L}])`, 'iu').test(text);
}

/**
 * Fork: who an event is for. A calendar linked to a person makes it theirs.
 * Otherwise a name in the title does ("Milo – Sam's birthday party", the
 * shape email import writes). An event naming nobody is for everyone.
 */
export function eventPeople(event: Event, members: Member[]): string[] | 'everyone' {
  const linked = members.filter((m) => (
    m.calendar_entity === event.calendarId || (m.additional_calendar_entities ?? []).includes(event.calendarId)
  ));
  const named = members.filter((m) => namesFor(m).some((n) => mentions(event.title, n)));
  const ids = [...new Set([...linked, ...named].map((m) => m.id))];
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
