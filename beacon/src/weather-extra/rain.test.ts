import { describe, expect, it } from 'vitest';
import { rainToday, supportsHourly } from './rain';

const DAY = new Date('2027-02-10T00:00:00+01:00').getTime();
const H = 60 * 60 * 1000;
const hour = (i: number, mm: number, probability?: number) => ({
  datetime: new Date(DAY + i * H).toISOString(),
  precipitation: mm,
  precipitation_probability: probability,
});

describe('rainToday', () => {
  it('finds the first wet spell and merges a one-hour gap', () => {
    const hours = [hour(8, 0), hour(14, 0.5), hour(15, 0), hour(16, 1.2), hour(19, 0.4)];
    expect(rainToday(hours, DAY + 9 * H, DAY + 24 * H)).toEqual({ start: DAY + 14 * H, end: DAY + 17 * H });
  });

  it('counts probability when there is no amount', () => {
    expect(rainToday([hour(12, 0, 70)], DAY, DAY + 24 * H)?.start).toBe(DAY + 12 * H);
  });

  it('starts at now when it is raining already', () => {
    expect(rainToday([hour(9, 1)], DAY + 9.5 * H, DAY + 24 * H)?.start).toBe(DAY + 9.5 * H);
  });

  it('is null when dry or when the rain is tomorrow', () => {
    expect(rainToday([hour(10, 0), hour(11, 0.1)], DAY, DAY + 24 * H)).toBeNull();
    expect(rainToday([hour(26, 3)], DAY, DAY + 24 * H)).toBeNull();
  });
});

describe('supportsHourly', () => {
  it('reads the hourly feature bit', () => {
    expect(supportsHourly({ supported_features: 3 })).toBe(true);
    expect(supportsHourly({ supported_features: 1 })).toBe(false);
  });
});
