import { describe, expect, it } from 'vitest';
import { dayNumber } from './choices';
import { reasonText } from './reason';

const t = (key: string, vars?: Record<string, unknown>) => `${key}${vars ? JSON.stringify(vars) : ''}`;

describe('dinner reason text (fork)', () => {
  const today = '2026-12-19';
  it('counts ages from today', () => {
    expect(reasonText({ kind: 'gap', lastDay: dayNumber('2026-12-15') }, t as never, today, 'en-GB'))
      .toBe('dinners.lastHad{"when":"dinners.daysAgo{\\"n\\":4}"}');
  });
  it('names the day for a dish already on the plan, never "yesterday"', () => {
    expect(reasonText({ kind: 'gap', lastDay: dayNumber('2026-12-24') }, t as never, today, 'en-GB'))
      .toBe('dinners.plannedFor{"day":"Thu 24"}');
    expect(reasonText({ kind: 'gap', lastDay: dayNumber(today) }, t as never, today, 'en-GB'))
      .toBe('dinners.plannedFor{"day":"Sat 19"}');
  });
});
