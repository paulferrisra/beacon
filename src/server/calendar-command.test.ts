import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const { calendarCommand } = createRequire(import.meta.url)('../../lib/calendar-command.cjs');
const base = { entity_id: 'calendar.family', uid: 'u' };

describe('calendar commands', () => {
  it('names the day for one of a series', () => {
    expect(calendarCommand({ op: 'delete_one', ...base, recurrence_id: 'u_1' }).command)
      .toEqual({ type: 'calendar/event/delete', ...base, recurrence_id: 'u_1' });
    expect(calendarCommand({ op: 'update_one', ...base, recurrence_id: 'u_1', event: { summary: 'x' } }).command)
      .toEqual({ type: 'calendar/event/update', ...base, event: { summary: 'x' }, recurrence_id: 'u_1' });
  });

  it('refuses one of a series without a day, which would take them all', () => {
    for (const op of ['delete_one', 'update_one']) {
      expect(calendarCommand({ op, ...base, event: {} })).toEqual({ error: 'Missing recurrence_id' });
      expect(calendarCommand({ op, ...base, event: {}, recurrence_id: '' })).toEqual({ error: 'Missing recurrence_id' });
    }
  });

  it('leaves the plain ones as they were', () => {
    expect(calendarCommand({ op: 'delete', ...base }).command).toEqual({ type: 'calendar/event/delete', ...base });
    expect(calendarCommand({ op: 'update', ...base, event: {} }).command).toEqual({ type: 'calendar/event/update', ...base, event: {} });
    expect(calendarCommand({ op: 'create', entity_id: 'calendar.family', event: {} }).command).toEqual({ type: 'calendar/event/create', entity_id: 'calendar.family', event: {} });
    expect(calendarCommand({ op: 'delete', entity_id: 'calendar.family' }).error).toMatch(/uid/);
    expect(calendarCommand({ op: 'update', ...base }).error).toMatch(/payload/);
    expect(calendarCommand({ op: 'toString', ...base }).error).toMatch(/op must be/);
    expect(calendarCommand(null).error).toMatch(/Missing op/);
  });
});
