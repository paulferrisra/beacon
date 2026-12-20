import { describe, expect, it } from 'vitest';
import { findStepTimes } from './times';

const MIN = 60_000;
const one = (text: string) => findStepTimes(text).map((t) => [t.text, t.ms]);

describe('findStepTimes', () => {
  it('finds minutes, hours and longer stretches of seconds', () => {
    expect(one('Simmer for 20 minutes.')).toEqual([['20 minutes', 20 * MIN]]);
    expect(one('Bake 1 hour.')).toEqual([['1 hour', 60 * MIN]]);
    expect(one('Rest 10 mins, then 5 min more')).toEqual([['10 mins', 10 * MIN], ['5 min', 5 * MIN]]);
    expect(one('Roast 2 hrs')).toEqual([['2 hrs', 120 * MIN]]);
    expect(one('Microwave 90 seconds')).toEqual([['90 seconds', 90_000]]);
    expect(one('Cook 1 minute 30 seconds')).toEqual([['1 minute 30 seconds', 90_000]]);
    expect(one('Koka 1 minut och 30 sekunder')).toEqual([['1 minut och 30 sekunder', 90_000]]);
  });

  it('reads fractions and words', () => {
    expect(one('Cook 1½ hours')).toEqual([['1½ hours', 90 * MIN]]);
    expect(one('Cook 1 1/2 hours')).toEqual([['1 1/2 hours', 90 * MIN]]);
    expect(one('Cook 1.5 hours')).toEqual([['1.5 hours', 90 * MIN]]);
    expect(one('Leave for half an hour')).toEqual([['half an hour', 30 * MIN]]);
    expect(one('Wait an hour')).toEqual([['an hour', 60 * MIN]]);
    expect(one('Fry for five minutes')).toEqual([['five minutes', 5 * MIN]]);
    expect(one('a 5-minute rest')).toEqual([['5-minute', 5 * MIN]]);
    expect(one('cook for 2 more minutes')).toEqual([['2 more minutes', 2 * MIN]]);
  });

  it('starts a range at the lower end', () => {
    expect(one('Bake 20–25 minutes')).toEqual([['20–25 minutes', 20 * MIN]]);
    expect(one('Bake 10 to 12 minutes')).toEqual([['10 to 12 minutes', 10 * MIN]]);
    expect(one('Fry 2 or 3 minutes')).toEqual([['2 or 3 minutes', 2 * MIN]]);
    expect(one('Bake 45 minutes to 1 hour')).toEqual([['45 minutes to 1 hour', 45 * MIN]]);
  });

  it('joins hours and minutes', () => {
    expect(one('Roast 1 hour 15 minutes')).toEqual([['1 hour 15 minutes', 75 * MIN]]);
    expect(one('Roast 1 hour and 15 minutes')).toEqual([['1 hour and 15 minutes', 75 * MIN]]);
    expect(one('Roast 1 h 30 min')).toEqual([['1 h 30 min', 90 * MIN]]);
  });

  it('reads Swedish', () => {
    expect(one('Låt sjuda ca 20 minuter.')).toEqual([['20 minuter', 20 * MIN]]);
    expect(one('Baka i 1 timme')).toEqual([['1 timme', 60 * MIN]]);
    expect(one('Koka 2–3 min')).toEqual([['2–3 min', 2 * MIN]]);
    expect(one('Vila en halvtimme')).toEqual([['en halvtimme', 30 * MIN]]);
    expect(one('Baka 1,5 timmar')).toEqual([['1,5 timmar', 90 * MIN]]);
    expect(one('Baka 1 timme och 15 minuter')).toEqual([['1 timme och 15 minuter', 75 * MIN]]);
  });

  it('ignores things that are not times', () => {
    expect(one('Heat oven to 200°C. Add 2 tbsp oil and 300 g mince.')).toEqual([]);
    expect(one('Cut into 5 cm pieces')).toEqual([]);
    expect(one('Add a handful of mint')).toEqual([]);
    expect(one('Bake until golden')).toEqual([]);
    expect(one('Marinate 48 hours')).toEqual([]);
    expect(one('Use 1 tsp minced garlic')).toEqual([]);
    expect(one('On a second baking sheet, toss the chickpeas')).toEqual([]);
    expect(one('Whisk 30 seconds')).toEqual([]);
    expect(one('Stir for 45 sek')).toEqual([]);
  });

  it('gives the index of each phrase', () => {
    const text = 'Boil 10 minutes, rest 5 minutes';
    for (const t of findStepTimes(text)) expect(text.slice(t.index, t.index + t.text.length)).toBe(t.text);
  });
});
