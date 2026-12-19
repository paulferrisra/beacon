import { describe, expect, it } from 'vitest';
import { eventPeople, filterForPerson, mentions, stripWho, withWho } from './model';

const members = [
  { id: 'p', name: 'Jamie' },
  { id: 'a', name: 'Robin' },
  { id: 'e', name: 'Milo', calendar_entity: 'calendar.milo' },
  { id: 'v', name: 'Ivy' },
];
const ev = (title: string, calendarId = 'calendar.familjen') => ({ title, calendarId });

describe('person matching (fork)', () => {
  it('matches whole names, any case, not inside other words', () => {
    expect(mentions("Milo – Sam's birthday party", 'Milo')).toBe(true);
    expect(mentions("ivy's swimming", 'Ivy')).toBe(true);
    expect(mentions('Divya visit', 'Ivy')).toBe(false);
  });

  it('assigns by title, by linked calendar, or to everyone', () => {
    expect(eventPeople(ev('Milo – party'), members)).toEqual(['e']);
    expect(eventPeople(ev('Football', 'calendar.milo'), members)).toEqual(['e']);
    expect(eventPeople(ev('Robin dentist'), members)).toEqual(['a']);
    expect(eventPeople(ev('Milo and Ivy swimming'), members)).toEqual(['e', 'v']);
    expect(eventPeople(ev('Family dinner'), members)).toBe('everyone');
  });

  it("filters to a person's own events plus everyone's", () => {
    const list = [ev('Milo – party'), ev('Ivy – swim'), ev('Dinner at Mormor')];
    expect(filterForPerson(list, 'v', members).map((e) => e.title)).toEqual(['Ivy – swim', 'Dinner at Mormor']);
    expect(filterForPerson(list, null, members)).toHaveLength(3);
  });
});

describe('Who line', () => {
  const people = [
    { id: 'e', name: 'Milo' },
    { id: 'a', name: 'Ivy' },
    { id: 'p', name: 'Jamie' },
  ];

  it('tags people from a Who or Vem line, in any case', () => {
    expect(eventPeople({ title: 'Swimming', calendarId: 'c', description: 'Bring towels\n\nWho: Milo, Ivy' }, people)).toEqual(['e', 'a']);
    expect(eventPeople({ title: 'Simning', calendarId: 'c', description: 'vem: ivy' }, people)).toEqual(['a']);
  });

  it('writes one Who line and strips it for the form', () => {
    const d = withWho('Bring towels\n\nWho: Jamie', ['Milo', 'Ivy']);
    expect(d).toBe('Bring towels\n\nWho: Milo, Ivy');
    expect(stripWho(d)).toBe('Bring towels');
    expect(withWho(d, [])).toBe('Bring towels');
    expect(withWho('', ['Milo'])).toBe('Who: Milo');
  });
});
