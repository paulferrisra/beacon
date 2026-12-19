import { describe, expect, it } from 'vitest';
import { countdownBars, countdownFor, nextBirthday, normalizeCountdowns } from './model';

describe('countdowns', () => {
  it('finds the next birthday and the age, with 29 February on the 28th', () => {
    expect(nextBirthday('2016-01-14', '2026-12-19')).toEqual({ date: '2027-01-14', age: 11 });
    expect(nextBirthday('2017-12-19', '2026-12-19')).toEqual({ date: '2026-12-19', age: 9 });
    expect(nextBirthday('2016-02-29', '2027-01-01')).toEqual({ date: '2027-02-28', age: 11 });
  });

  it('shows events and near birthdays soonest first, at most three', () => {
    const list = normalizeCountdowns([
      { id: 'a', title: 'Stockholm trip', date: '2027-01-02', since: '2026-12-01' },
      { id: 'b', title: 'Past', date: '2026-12-01', since: '2026-11-01' },
      { id: 'c', title: 'Ski week', date: '2027-02-20', since: '2026-12-19' },
      { id: 'd', title: 'Easter', date: '2027-03-28', since: '2026-12-19' },
    ]);
    const members = [
      { id: 'm1', name: 'Milo', birthday: '2016-01-14' },
      { id: 'm2', name: 'Ivy', birthday: '2020-05-03' },
    ];
    const bars = countdownBars(list, members, '2026-12-19');
    expect(bars.map((b) => [b.title, b.days])).toEqual([['Stockholm trip', 14], ['Milo', 26], ['Ski week', 63]]);
    expect(bars[0].progress).toBeCloseTo(1 - 14 / 32);
    expect(bars[1]).toMatchObject({ kind: 'birthday', age: 11 });
  });

  it('matches an event by title and day, ignoring case', () => {
    const list = normalizeCountdowns([{ id: 'a', title: 'Stockholm trip', date: '2027-01-02', since: '2026-12-01' }]);
    expect(countdownFor(list, ' stockholm TRIP', '2027-01-02')?.id).toBe('a');
    expect(countdownFor(list, 'Stockholm trip', '2027-01-03')).toBeUndefined();
  });
});
