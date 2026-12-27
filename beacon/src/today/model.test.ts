import { describe, expect, it } from 'vitest';
import { choreRings, leaveAdvice, onThisDay, photoTakenOn, pickNextUp } from './model';
import type { CalendarEvent } from '../types';
import type { Chore, FamilyMember } from '../types/family';

const ev = (id: string, start: string, end: string, allDay = false): CalendarEvent => ({
  id, title: id, start, end, allDay, calendarId: 'c', calendarName: 'C', color: '#000',
});

describe('pickNextUp', () => {
  const now = new Date(2027, 0, 9, 15, 18);
  const at = (h: number, m = 0) => new Date(2027, 0, 9, h, m).toISOString();

  it('picks the next event today and counts minutes', () => {
    const next = pickNextUp([
      ev('later', at(18, 30), at(19)),
      ev('piano', at(15, 45), at(16, 30)),
      ev('allday', at(0), at(23, 59), true),
      ev('on now', at(15), at(16)),
    ], now);
    expect(next).toMatchObject({ now: false, minutes: 27 });
    expect(next?.event.id).toBe('piano');
  });

  it('falls back to what is on now, and ignores tomorrow', () => {
    const tomorrow = new Date(2027, 0, 10, 9).toISOString();
    const next = pickNextUp([ev('on now', at(15), at(16)), ev('tomorrow', tomorrow, tomorrow)], now);
    expect(next).toMatchObject({ now: true, minutes: 0 });
    expect(next?.event.id).toBe('on now');
    expect(pickNextUp([ev('tomorrow', tomorrow, tomorrow)], now)).toBeNull();
  });
});

describe('photos', () => {
  it('reads dates from phone file names', () => {
    expect(photoTakenOn({ url: '/media/x/PXL_20211005_143000123.jpg' })).toEqual({ year: 2021, month: 10, day: 5 });
    expect(photoTakenOn({ url: '/m/2019-12-19%2010.00.00.jpg' })).toEqual({ year: 2019, month: 12, day: 19 });
    expect(photoTakenOn({ url: '/m/holiday.jpg' })).toBeNull();
    expect(photoTakenOn({ url: '/m/12345678901.jpg' })).toBeNull();
  });

  it('finds photos from this day in earlier years', () => {
    const now = new Date(2026, 11, 19);
    const found = onThisDay([
      { url: '/a/IMG_20211219_101010.jpg', source: 'ha_media' },
      { url: '/a/IMG_20261219_101010.jpg', source: 'ha_media' },
      { url: '/a/IMG_20211218_101010.jpg', source: 'ha_media' },
    ], now);
    expect(found).toHaveLength(1);
    expect(found[0].yearsAgo).toBe(5);
  });
});

describe('choreRings', () => {
  it('counts per member and for anyone', () => {
    const member = (id: string): FamilyMember => ({ id, name: id, color: '#123' } as FamilyMember);
    const chore = (id: string, assigned: string[]): Chore => ({ id, name: id, assigned_to: assigned, frequency: 'daily', value_cents: 0 });
    const rings = choreRings(
      [chore('a', ['milo']), chore('b', ['milo', 'ivy']), chore('c', [])],
      new Set(['a']),
      [member('milo'), member('ivy'), member('jamie')],
      'Anyone',
    );
    expect(rings.map((r) => [r.id, r.done, r.total])).toEqual([['milo', 1, 2], ['ivy', 0, 1], ['anyone', 0, 1]]);
  });

  it('uses each person\'s own count, so a shared chore is not done for both', () => {
    const member = (id: string): FamilyMember => ({ id, name: id, color: '#123' } as FamilyMember);
    const shared: Chore = { id: 'a', name: 'a', assigned_to: ['milo', 'ivy'], frequency: 'daily', value_cents: 0 };
    const rings = choreRings([shared], new Set(['a']), [member('milo'), member('ivy')], 'Anyone',
      (id) => ({ completed: id === 'milo' ? 1 : 0, total: 1 }));
    expect(rings.map((r) => [r.id, r.done])).toEqual([['milo', 1], ['ivy', 0]]);
  });
});

describe('leaveAdvice', () => {
  const start = Date.UTC(2027, 0, 9, 15, 45);
  const min = 60_000;
  it('counts down to leaving, with five minutes to park', () => {
    expect(leaveAdvice(start, 18, start - 40 * min)).toEqual({ kind: 'in', minutes: 17, drive: 18 });
    expect(leaveAdvice(start, 18, start - 20 * min)).toEqual({ kind: 'now', drive: 18 });
    expect(leaveAdvice(start, 18, start - 150 * min)).toEqual({ kind: 'at', time: start - 23 * min, drive: 18 });
  });
});
