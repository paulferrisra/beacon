import { describe, expect, it } from 'vitest';
import { clashFor, missingLegs, normalizeRides, rideKids, ridesFor, withRides, type RideEvent, type RideMember } from '../../lib/rides.cjs';

const members: RideMember[] = [
  { id: 'robin', name: 'Robin', role: 'parent', calendar_entity: 'calendar.robin' },
  { id: 'jamie', name: 'Jamie', role: 'parent' },
  { id: 'milo', name: 'Milo', role: 'child' },
  { id: 'ivy', name: 'Ivy', role: 'child' },
];
const event = (over: Partial<RideEvent> = {}): RideEvent => ({
  title: 'Milo – football', calendarId: 'calendar.family', start: '2027-03-09T17:00:00+01:00', end: '2027-03-09T18:00:00+01:00', allDay: false, ...over,
});
const none = normalizeRides(null);
const now = Date.parse('2027-03-08T09:00:00+01:00');

describe('lifts', () => {
  it('asks only about timed events for a child', () => {
    expect(rideKids(event(), members).map((m) => m.id)).toEqual(['milo']);
    expect(rideKids(event({ title: 'Swim', description: 'Who: Ivy' }), members).map((m) => m.id)).toEqual(['ivy']);
    expect(rideKids(event({ title: 'Dinner' }), members)).toEqual([]);
    expect(rideKids(event({ allDay: true }), members)).toEqual([]);
    expect(missingLegs(event(), none, members)).toEqual(['there', 'home']);
    // Robin's going too.
    expect(missingLegs(event({ description: 'Who: Milo, Robin' }), none, members)).toEqual([]);
  });

  it('uses the usual answer every week, and a different one for one day', () => {
    let rides = withRides(none, event(), { there: 'm:robin', home: 'm:jamie' }, true, now);
    const nextWeek = event({ start: '2027-03-16T17:00:00+01:00', end: '2027-03-16T18:00:00+01:00' });
    const saturday = event({ start: '2027-03-13T10:00:00+01:00', end: '2027-03-13T11:00:00+01:00' });
    expect(ridesFor(nextWeek, rides, members)).toEqual({ there: 'm:robin', home: 'm:jamie' });
    expect(missingLegs(saturday, rides, members)).toHaveLength(2);
    rides = withRides(rides, nextWeek, { there: 'bus', home: 'm:jamie' }, false, now);
    expect(ridesFor(nextWeek, rides, members).there).toBe('bus');
    expect(ridesFor(event(), rides, members).there).toBe('m:robin');
    // Saved for every week again, the one-off goes.
    rides = withRides(rides, nextWeek, { there: 'm:jamie', home: 'm:jamie' }, true, now);
    expect(ridesFor(nextWeek, rides, members).there).toBe('m:jamie');
  });

  it('reads lines typed in the event, in English and Swedish', () => {
    expect(ridesFor(event({ description: 'Boots!\nThere: Robin\nHome: bus' }), none, members)).toEqual({ there: 'm:robin', home: 'bus' });
    const typed = event({ description: 'Dit: Jamie\nHem: Grandma' });
    expect(ridesFor(typed, none, members)).toEqual({ there: 'm:jamie', home: 't:Grandma' });
    // What's tapped wins.
    expect(ridesFor(typed, withRides(none, typed, { there: 'm:robin', home: 'self' }, true, now), members)).toEqual({ there: 'm:robin', home: 'self' });
  });

  it('spots a driver who is busy, or driving somewhere else', () => {
    const rides = withRides(none, event(), { there: 'm:robin', home: 'm:robin' }, false, now);
    const work = event({ title: 'Meeting', calendarId: 'calendar.robin', start: '2027-03-09T16:00:00+01:00', end: '2027-03-09T16:45:00+01:00' });
    expect(clashFor(event(), 'there', rides, members, [event(), work])).toBe(work);
    expect(clashFor(event(), 'home', rides, members, [event(), work])).toBeNull();
    const here = event({ location: 'Sports hall' });
    const swim = event({ title: 'Ivy – swimming', location: 'Pool', start: '2027-03-09T17:10:00+01:00' });
    const both = withRides(rides, swim, { there: 'm:robin' }, false, now);
    expect(clashFor(here, 'there', both, members, [here, swim])).toBe(swim);
    expect(clashFor(here, 'there', both, members, [here, { ...swim, location: 'sports hall' }])).toBeNull();
  });

  it('forgets old days and refuses junk', () => {
    const old = withRides(none, event(), { there: 'bus' }, false, now);
    const later = withRides(old, event({ title: 'Milo – chess' }), { there: 'bus' }, false, now + 30 * 86_400_000);
    expect(Object.keys(later.days)).toHaveLength(1);
    expect(normalizeRides({ days: { a: { there: 'plane', home: 'm:' } }, usual: [] })).toEqual({ days: {}, usual: {} });
  });
});
