interface WhoMember {
  id: string;
  name: string;
  calendar_entity?: string;
  additional_calendar_entities?: string[];
}
interface WhoEvent {
  title: string;
  calendarId: string;
  description?: string;
}
export const WHO_LINE: RegExp;
export function namesFor(member: { name: string }): string[];
export function mentions(text: string, name: string): boolean;
export function whoText(description: string | undefined): string;
export function namedPeople(title: string, description: string | undefined, members: readonly WhoMember[]): string[];
export function eventPeople(event: WhoEvent, members: readonly WhoMember[]): string[] | 'everyone';
