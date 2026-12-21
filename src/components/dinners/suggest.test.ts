import { describe, expect, it } from 'vitest';
import type { MealPlanEntry } from '../../types/meals';
import type { DinnerChoice } from './choices';
import { suggestFor, suggestWeek } from './suggest';

const c = (id: string, name: string, extra: Partial<DinnerChoice> = {}): DinnerChoice => ({ id, name, ingredients: [], cookable: true, ...extra });
const dinner = (date: string, recipe_id: string, name = recipe_id): MealPlanEntry => ({ date, meal_type: 'Dinner', name, recipe_id });

// Week of Monday 14 – Sunday 20 December 2026.
const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];

describe('dinner suggestions (fork)', () => {
  const burgers = c('br_burger', 'Veggie burgers', { every: 14 });
  const curry = c('br_curry', 'Curry', { favourite: true, totalMinutes: 60 });
  const pasta = c('br_pasta', 'Pasta', { totalMinutes: 25 });
  const soup = c('br_soup', 'Soup', { totalMinutes: 90 });
  const fresh = c('br_fresh', 'New thing');
  const choices = [burgers, curry, pasta, soup, fresh];

  it('puts a due regular first, then a missed favourite, one new dish, then the longest gap', () => {
    const entries = [
      dinner('2026-11-30', 'br_burger'), // 17 days before the 17th: due every 14
      dinner('2026-10-20', 'br_curry'), // 8 weeks: missed favourite
      dinner('2026-11-20', 'br_soup'),
      dinner('2026-12-01', 'br_pasta'),
    ];
    const list = suggestFor('2026-12-17', { choices, entries, weekDates: week });
    expect(list.map((s) => [s.choice.name, s.reason.kind])).toEqual([
      ['Veggie burgers', 'due'],
      ['Curry', 'missed'],
      ['New thing', 'new'],
      ['Pasta', 'gap'], // weeknight: quick first
      ['Soup', 'gap'],
    ]);
    expect(list[1].reason).toMatchObject({ kind: 'missed' });
  });

  it('skips regulars that are not due and dishes within ten days or already this week', () => {
    const entries = [
      dinner('2026-12-10', 'br_burger'), // 9 days before the 19th, every 14: not due
      dinner('2026-12-12', 'br_pasta'), // 7 days: too soon
      dinner('2026-12-15', 'br_soup'), // already this week
      dinner('2026-12-27', 'br_curry'), // planned 8 days after: too close
    ];
    const list = suggestFor('2026-12-19', { choices, entries, weekDates: week });
    expect(list.map((s) => s.choice.name)).toEqual(['New thing']);
  });

  it('fills a week without repeating dishes, and honours Swap', () => {
    const entries = [dinner('2026-11-01', 'br_burger'), dinner('2026-11-01', 'br_soup', 'Soup'), dinner('2026-10-01', 'br_pasta')];
    const days = ['2026-12-18', '2026-12-19', '2026-12-20'];
    const filled = suggestWeek(days, { choices, entries, weekDates: week });
    const names = days.map((d) => filled[d]?.suggestion.choice.name);
    expect(names[0]).toBe('Veggie burgers');
    expect(new Set(names).size).toBe(3);
    expect(Object.values(filled).filter((d) => d.suggestion.reason.kind === 'new').length).toBeLessThanOrEqual(1);
    const swapped = suggestWeek(days, { choices, entries, weekDates: week }, { '2026-12-18': 1 });
    expect(swapped['2026-12-18'].suggestion.choice.name).not.toBe('Veggie burgers');
  });

  it('never suggests sides, and brings the recipes a dinner goes with', () => {
    const naan = c('br_naan', 'Naan', { side: true });
    const dal = c('br_dal', 'Dal', { goesWith: ['br_naan', 'br_gone'] });
    const list = suggestFor('2026-12-19', { choices: [naan, dal], entries: [], weekDates: week });
    expect(list.map((s) => s.choice.name)).toEqual(['Dal']);
    expect(list[0].extras.map((e) => e.name)).toEqual(['Naan']);
  });

  it('keeps a linked dish for the rest of the week once it is suggested', () => {
    const salad = c('br_salad', 'Salad');
    const fish = c('br_fish', 'Fish', { every: 14, goesWith: ['br_salad'] });
    const filled = suggestWeek(['2026-12-18', '2026-12-19'], { choices: [fish, salad], entries: [], weekDates: week });
    expect(filled['2026-12-18'].suggestion.choice.name).toBe('Fish');
    expect(filled['2026-12-19']).toBeUndefined();
  });

  it('drops out-of-season dishes and puts in-season ones first', () => {
    const stew = c('br_stew', 'Stew', { season: 'winter' });
    const gazpacho = c('br_gazpacho', 'Gazpacho', { season: 'summer' });
    const toast = c('br_toast', 'Cheese toast', { totalMinutes: 10 });
    const entries = [dinner('2026-11-01', 'br_stew'), dinner('2026-10-01', 'br_toast'), dinner('2026-06-01', 'br_gazpacho')];
    const winter = suggestFor('2026-12-17', { choices: [stew, gazpacho, toast], entries, weekDates: week });
    expect(winter.map((s) => s.choice.name)).toEqual(['Stew', 'Cheese toast']);
    expect(winter[0].season).toBe('winter');
    const july = ['2027-07-05', '2027-07-06', '2027-07-07', '2027-07-08', '2027-07-09', '2027-07-10', '2027-07-11'];
    const summer = suggestFor('2027-07-08', { choices: [stew, gazpacho, toast], entries, weekDates: july });
    expect(summer.map((s) => s.choice.name)).toEqual(['Gazpacho', 'Cheese toast']);
  });

  it('suggests emailed recipes straight away, even when this week already has something new', () => {
    const emailed = c('br_mailed', 'Kålpudding', { fromEmail: 'Robin' });
    const soup2 = c('br_soup2', 'Soppa', { fromEmail: 'Robin' });
    const entries = [dinner('2026-12-15', 'br_fresh'), dinner('2026-11-01', 'br_curry')];
    const list = suggestFor('2026-12-19', { choices: [fresh, emailed, soup2, curry, pasta], entries, weekDates: week });
    expect(list.slice(0, 3).map((s) => [s.choice.name, s.reason.kind])).toEqual([['Kålpudding', 'new'], ['Soppa', 'new'], ['Curry', 'missed']]);
    expect(list[0].reason).toEqual({ kind: 'new', from: 'Robin' });
    const filled = suggestWeek(['2026-12-18', '2026-12-19'], { choices: [emailed, soup2, curry], entries: [], weekDates: week });
    expect(Object.values(filled).map((d) => d.suggestion.choice.name)).toEqual(['Kålpudding', 'Soppa']);
  });
});
