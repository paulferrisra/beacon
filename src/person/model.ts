import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';
import { WHO_LINE, eventPeople, mentions, namedPeople, whoText } from '../../lib/who.cjs';

/**
 * Fork: who an event is for travels in its description as one line,
 * "Who: Milo, Ivy" ("Vem:" works too). It syncs through Google Calendar
 * and anyone can type it on their phone.
 */
export { eventPeople, mentions, namedPeople, whoText };

type Member = Pick<FamilyMember, 'id' | 'name' | 'calendar_entity' | 'additional_calendar_entities'>;
type Event = Pick<CalendarEvent, 'title' | 'calendarId'> & Pick<Partial<CalendarEvent>, 'description'>;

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
