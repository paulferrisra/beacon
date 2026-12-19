import { describe, expect, it } from 'vitest';
import { averageOver, bestDelay, cheapestWindow, oreFactor, parsePriceSlots, priceLevel, windowStartingNow } from './prices';

const DAY = new Date('2027-02-10T00:00:00+01:00').getTime();
const H = 60 * 60 * 1000;

function hourly(values: number[], offsetDays = 0) {
  return values.map((value, i) => ({
    start: new Date(DAY + offsetDays * 24 * H + i * H).toISOString(),
    end: new Date(DAY + offsetDays * 24 * H + (i + 1) * H).toISOString(),
    value,
  }));
}

describe('parsePriceSlots', () => {
  it('cuts hourly prices into 15-minute öre slices', () => {
    const slots = parsePriceSlots({ unit_of_measurement: 'SEK/kWh', raw_today: hourly([1.5, 2]) });
    expect(slots).toHaveLength(8);
    expect(slots[0].ore).toBeCloseTo(150);
    expect(slots[4].ore).toBeCloseTo(200);
  });

  it('leaves öre alone and skips tomorrow when it is not valid yet', () => {
    const slots = parsePriceSlots({
      unit_of_measurement: 'öre/kWh',
      raw_today: hourly([90]),
      raw_tomorrow: hourly([10], 1),
      tomorrow_valid: false,
    });
    expect(slots).toHaveLength(4);
    expect(slots[0].ore).toBe(90);
  });

  it('ignores junk rows', () => {
    expect(parsePriceSlots({ raw_today: [null, { start: 'x', end: 'y', value: 1 }] })).toEqual([]);
  });
});

describe('oreFactor', () => {
  it('treats a missing unit as SEK', () => {
    expect(oreFactor(undefined)).toBe(100);
    expect(oreFactor('SEK/kWh')).toBe(100);
    expect(oreFactor('öre/kWh')).toBe(1);
  });
});

describe('cheapestWindow', () => {
  const prices = [3, 3, 1, 1, 1, 3, 0.5, 4];
  const slots = parsePriceSlots({ raw_today: hourly(prices) });

  it('finds the cheapest run of the given length', () => {
    const win = cheapestWindow(slots, 180, DAY);
    expect(win?.start).toBe(DAY + 2 * H);
    expect(win?.end).toBe(DAY + 5 * H);
    expect(win?.average).toBeCloseTo(100);
  });

  it('never starts before the current slice', () => {
    const win = cheapestWindow(slots, 60, DAY + 6 * H + 20 * 60 * 1000);
    expect(win?.start).toBe(DAY + 6 * H + 15 * 60 * 1000);
  });

  it('returns null when the data is too short', () => {
    expect(cheapestWindow(slots, 180, DAY + 6 * H)).toBeNull();
  });

  it('runs on into tomorrow', () => {
    const both = parsePriceSlots({ raw_today: hourly(prices), raw_tomorrow: hourly([0.1, 0.1, 0.1], 1) });
    const win = cheapestWindow(both, 180, DAY + 7 * H);
    expect(win?.start).toBe(DAY + 24 * H);
  });
});

describe('windowStartingNow and priceLevel', () => {
  const slots = parsePriceSlots({ raw_today: hourly([1, 2, 3, 4, 5, 6]) });

  it('averages the run that starts now', () => {
    expect(windowStartingNow(slots, 120, DAY)?.average).toBeCloseTo(150);
  });

  it('ranks a price within the day', () => {
    expect(priceLevel(slots, 100, DAY)).toBe('cheap');
    expect(priceLevel(slots, 600, DAY)).toBe('expensive');
    expect(priceLevel(slots, 350, DAY)).toBe('normal');
  });
});

describe('bestDelay', () => {
  // 01:00–04:00 cheap, the rest dear.
  const slots = parsePriceSlots({ raw_today: hourly([3, 1, 1, 1, 3, 3, 3, 3]) });

  it('gives a dishwasher the start delay in whole hours', () => {
    const advice = bestDelay(slots, 120, DAY + 10 * 60 * 1000, 'start');
    // Start at 01:10 → mostly cheap. 00:10 + 1 h.
    expect(advice?.delayMinutes).toBe(60);
    expect(advice?.start).toBe(DAY + 70 * 60 * 1000);
    expect(advice?.average).toBeCloseTo(100);
  });

  it('gives a washing machine the time until it finishes', () => {
    const advice = bestDelay(slots, 120, DAY, 'finish');
    // Finish at 03:00 (start 01:00) or 04:00 (start 02:00): both 100, earliest wins.
    expect(advice?.delayMinutes).toBe(180);
    expect(advice?.end).toBe(DAY + 3 * H);
    expect(advice?.nowAverage).toBeCloseTo(200);
  });

  it('never suggests a finish delay shorter than the cycle', () => {
    const advice = bestDelay(slots, 150, DAY, 'finish');
    expect(advice?.delayMinutes).toBeGreaterThanOrEqual(180);
  });

  it('returns null without enough prices', () => {
    expect(bestDelay(slots, 120, DAY + 7 * H, 'start')).toBeNull();
  });
});

describe('averageOver', () => {
  const slots = parsePriceSlots({ raw_today: hourly([1, 3]) });
  it('weights partial slices', () => {
    expect(averageOver(slots, DAY + 30 * 60 * 1000, DAY + 90 * 60 * 1000)).toBeCloseTo(200);
    expect(averageOver(slots, DAY + H, DAY + 3 * H)).toBeNull();
  });
});
