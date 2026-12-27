import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toWsEventPayload } from '../api/homeassistant';
import type { CalendarEvent } from '../types';
import { CalendarNotSupportedError, useCalendarEvents } from '../hooks/useCalendarEvents';
import { mergeEventsForRange } from '../utils/event-fetch-range';
import { changeEvent, deleteEvent, WholeSeriesError, type EventRef } from './change-event';

const rest = vi.hoisted(() => ({ haFetch: vi.fn(), callBeaconAction: vi.fn() }));
vi.mock('../api/ha-rest', async (original) => ({ ...(await original<object>()), ...rest, hasToken: () => true }));

const day = (n: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: `swim|swim_${n}`, uid: 'swim', recurrenceId: `swim_${n}`, repeats: true, title: 'Ivy – swimming',
  start: `2027-03-0${n}T17:00:00`, end: `2027-03-0${n}T18:00:00`, allDay: false,
  calendarId: 'calendar.family', calendarName: 'Family', color: '#10b981', ...extra,
});
const changes = { summary: 'Ivy – swimming', start_date_time: '2027-03-02T16:00:00', end_date_time: '2027-03-02T17:00:00' };

/** A calendar that, like Google through Home Assistant, can't edit. */
function google() {
  const calls: unknown[][] = [];
  return {
    calls,
    update: vi.fn(async () => { throw new CalendarNotSupportedError('update'); }),
    remove: async (calendarId: string, ref: EventRef) => { calls.push(['remove', calendarId, ref]); },
    create: async (calendarId: string, fields: object) => { calls.push(['create', calendarId, fields]); },
  };
}

describe('changing one day of a series', () => {
  it('replaces that day only, and keeps its place', async () => {
    const ops = google();
    await changeEvent(ops, day(2, { location: 'Pool' }), 'calendar.family', changes);
    expect(ops.calls).toEqual([
      ['remove', 'calendar.family', { uid: 'swim', recurrenceId: 'swim_2' }],
      ['create', 'calendar.family', { ...changes, location: 'Pool' }],
    ]);
  });

  it('moves only that day to another calendar', async () => {
    const ops = google();
    await changeEvent(ops, day(2), 'calendar.other', changes);
    expect(ops.update).not.toHaveBeenCalled();
    expect(ops.calls.map((c) => c.slice(0, 2))).toEqual([['remove', 'calendar.family'], ['create', 'calendar.other']]);
    expect(ops.calls[0][2]).toEqual({ uid: 'swim', recurrenceId: 'swim_2' });
  });

  it('touches nothing when the day has no id of its own', async () => {
    const ops = google();
    await expect(changeEvent(ops, day(2, { recurrenceId: undefined }), 'calendar.family', changes)).rejects.toThrow(WholeSeriesError);
    expect(() => deleteEvent(ops, day(2, { recurrenceId: undefined }), false)).toThrow(WholeSeriesError);
    expect(ops.update).not.toHaveBeenCalled();
    expect(ops.calls).toEqual([]);
  });

  it('keeps the event when an edit fails for another reason', async () => {
    const ops = { ...google(), update: async () => { throw new Error('offline'); } };
    await expect(changeEvent(ops, day(2), 'calendar.family', changes)).rejects.toThrow('offline');
    expect(ops.calls).toEqual([]);
  });

  it('deletes the lot only when asked', async () => {
    const ops = google();
    await deleteEvent(ops, day(2), false);
    await deleteEvent(ops, day(2), true);
    expect(ops.calls.map((c) => c[2])).toEqual([{ uid: 'swim', recurrenceId: 'swim_2' }, { uid: 'swim' }]);
  });

  it('still changes an ordinary event by its uid', async () => {
    const ops = google();
    await changeEvent(ops, { ...day(2), id: 'party', uid: undefined, recurrenceId: undefined, repeats: undefined }, 'calendar.family', changes);
    expect(ops.calls[0]).toEqual(['remove', 'calendar.family', { uid: 'party' }]);
  });
});

it("leaves out what Home Assistant sent as null, which it won't take back", () => {
  const sent = { ...changes, description: null, location: null } as unknown as Parameters<typeof toWsEventPayload>[0];
  expect(toWsEventPayload(sent)).toEqual({ summary: 'Ivy – swimming', dtstart: '2027-03-02T16:00:00', dtend: '2027-03-02T17:00:00' });
});

describe('repeating events from Home Assistant', () => {
  beforeEach(() => { rest.haFetch.mockReset(); rest.callBeaconAction.mockReset().mockResolvedValue({}); });

  it('get an id per day, and the hub is told which one', async () => {
    const row = (n: number) => ({ uid: 'swim', recurrence_id: `swim_${n}`, rrule: null, summary: 'Swimming', start: { dateTime: `2027-03-0${n}T17:00:00` }, end: { dateTime: `2027-03-0${n}T18:00:00` } });
    rest.haFetch.mockImplementation(async (path: string) => (
      path === '/api/calendars' ? [{ entity_id: 'calendar.family', name: 'Family' }]
        : [row(1), row(2), { ...row(3), uid: 'party', recurrence_id: null }]
    ));
    const { result } = renderHook(() => useCalendarEvents(true));
    await act(() => result.current.fetchEvents('2027-03-01T00:00:00Z', '2027-03-08T00:00:00Z'));
    const { events } = result.current;
    expect(events.map((e) => e.id)).toEqual(['swim|swim_1', 'swim|swim_2', 'party']);
    expect(events.map((e) => e.repeats ?? false)).toEqual([true, true, false]);

    await result.current.deleteEvent('calendar.family', { uid: 'swim', recurrenceId: 'swim_2' });
    // Its own op: a hub from before this change refuses it rather than deleting the series.
    expect(rest.callBeaconAction).toHaveBeenLastCalledWith('/beacon-action/calendar-event', { op: 'delete_one', entity_id: 'calendar.family', uid: 'swim', recurrence_id: 'swim_2' });
    await result.current.deleteEvent('calendar.family', { uid: 'party' });
    expect(rest.callBeaconAction).toHaveBeenLastCalledWith('/beacon-action/calendar-event', { op: 'delete', entity_id: 'calendar.family', uid: 'party' });
  });

  it('stay on screen in one week when another week loads', () => {
    const range = { startMs: Date.parse('2027-03-08T00:00:00'), endMs: Date.parse('2027-03-15T00:00:00') };
    const next = day(9);
    expect(mergeEventsForRange([day(2)], [next], range).map((e) => e.recurrenceId)).toEqual(['swim_2', 'swim_9']);
  });
});
