/**
 * Fork: changing, moving and deleting events without losing the rest of a
 * repeating series. Every day of a series has the same uid, so asking Home
 * Assistant to delete by uid alone deletes all of them.
 */
import type { CalendarEvent } from '../types';
import { CalendarNotSupportedError } from '../hooks/useCalendarEvents';

/** The event as its calendar knows it. `recurrenceId` picks one day of a series. */
export interface EventRef { uid: string; recurrenceId?: string }

export interface EventFields {
  summary: string;
  start_date_time?: string;
  end_date_time?: string;
  start_date?: string;
  end_date?: string;
  description?: string;
  location?: string;
  rrule?: string;
}

export interface EventOps {
  create: (calendarId: string, fields: EventFields) => Promise<void>;
  update: (calendarId: string, ref: EventRef, fields: EventFields) => Promise<void>;
  remove: (calendarId: string, ref: EventRef) => Promise<void>;
}

/** Thrown when one day of a series can't be told from the rest. */
export class WholeSeriesError extends Error {
  constructor() {
    super("Beacon can't change just one day of this series. Change it in its own calendar.");
    this.name = 'WholeSeriesError';
  }
}

/** This event only. For a series, that's one day of it. */
export function refOf(event: CalendarEvent): EventRef {
  if (event.repeats && !event.recurrenceId) throw new WholeSeriesError();
  return { uid: event.uid ?? event.id, ...(event.recurrenceId ? { recurrenceId: event.recurrenceId } : {}) };
}

export function deleteEvent(ops: EventOps, event: CalendarEvent, series: boolean): Promise<void> {
  return ops.remove(event.calendarId, series ? { uid: event.uid ?? event.id } : refOf(event));
}

/**
 * Save changes to this event. Calendars that can't edit (Google, through Home
 * Assistant) and moves to another calendar take a delete and a new event.
 */
export async function changeEvent(ops: EventOps, event: CalendarEvent, calendarId: string, changes: EventFields): Promise<void> {
  const ref = refOf(event);
  // The form has no location, so a new copy would lose it.
  const fields = { ...changes, ...(event.location && changes.location === undefined ? { location: event.location } : {}) };
  if (calendarId === event.calendarId) {
    try {
      await ops.update(calendarId, ref, fields);
      return;
    } catch (err) {
      if (!(err instanceof CalendarNotSupportedError)) throw err;
    }
  }
  await ops.remove(event.calendarId, ref);
  await ops.create(calendarId, fields);
}
