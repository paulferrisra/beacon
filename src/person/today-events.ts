import { parseISO } from 'date-fns';
import { occursOn } from '../components/focus/kid-model';
import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';
import { eventPeople, mentions } from './model';

/** "Milo – Sam's party" reads as "Sam's party" next to Milo's name. */
export function ownTitle(title: string, member: Pick<FamilyMember, 'name'>): string {
  const first = member.name.trim().split(/\s+/)[0] ?? '';
  for (const name of [member.name.trim(), first]) {
    const m = title.match(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[–—:-]\\s*`, 'iu'));
    if (m && mentions(title, name)) return title.slice(m[0].length) || title;
  }
  return title;
}

/** Fork: this person's own next timed event today, including one that's on now. */
export function nextOwnEvent(events: CalendarEvent[], memberId: string, members: FamilyMember[], now: Date): CalendarEvent | undefined {
  return events
    .filter((e) => !e.allDay && occursOn(e, now) && parseISO(e.end) > now)
    .filter((e) => { const p = eventPeople(e, members); return p !== 'everyone' && p.includes(memberId); })
    .sort((a, b) => parseISO(a.start).getTime() - parseISO(b.start).getTime())[0];
}
