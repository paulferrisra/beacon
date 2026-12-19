import { describe, expect, it } from 'vitest';
import { movementsFromHistory, peopleFromSettings, peopleToday } from '../../lib/people-today.cjs';

describe('people today (fork)', () => {
  it('keeps only person entities from the settings', () => {
    expect(peopleFromSettings({ homeControl: { people: ['person.robin', 'device_tracker.x', 'person.robin', 'person.Bad', 3] } }))
      .toEqual(['person.robin']);
  });

  it('finds the last home/out flip and ignores zone changes and unknown', () => {
    const moves = movementsFromHistory([[
      { entity_id: 'person.robin', state: 'home', last_changed: '2026-12-19T06:00:00Z' },
      { state: 'not_home', last_changed: '2026-12-19T07:05:00Z' },
      { state: 'Skolan', last_changed: '2026-12-19T07:30:00Z' },
      { state: 'unknown', last_changed: '2026-12-19T09:00:00Z' },
      { state: 'not_home', last_changed: '2026-12-19T14:30:00Z' },
      { state: 'home', last_changed: '2026-12-19T15:10:00Z' },
    ], [
      { entity_id: 'person.jamie', state: 'home', last_changed: '2026-12-18T20:00:00Z' },
    ]]);
    expect(moves.get('person.robin')).toEqual({
      home: true,
      changedAt: '2026-12-19T15:10:00Z',
      moves: [{ home: false, at: '2026-12-19T07:05:00Z' }, { home: true, at: '2026-12-19T15:10:00Z' }],
    });
    expect(moves.get('person.jamie')).toEqual({ home: true, changedAt: null, moves: [] });
  });

  it('returns names and home/out only, never locations', async () => {
    const calls: string[] = [];
    const haRequest = async (_m: string, path: string) => {
      calls.push(path);
      if (path.startsWith('/api/history/')) {
        return { status: 200, data: [[{ entity_id: 'person.robin', state: 'home' }, { state: 'not_home', last_changed: '2026-12-19T08:05:00Z' }]] };
      }
      return { status: 200, data: { state: 'Skolan', attributes: { friendly_name: 'Robin', latitude: 59.3, longitude: 18.1 } } };
    };
    const people = await peopleToday({ settings: { homeControl: { people: ['person.robin'] } }, haRequest, now: Date.parse('2026-12-19T16:00:00Z') });
    expect(people).toEqual([{ id: 'person.robin', name: 'Robin', home: false, changedAt: '2026-12-19T08:05:00Z', moves: [{ home: false, at: '2026-12-19T08:05:00Z' }] }]);
    expect(calls[0]).toContain('filter_entity_id=person.robin');
  });
});
