import { describe, expect, it, vi } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createTravelTime, regionFor, minutesFrom } = require('../../lib/travel-time.cjs');

function fakeHa(routes: unknown[] | null, withWaze = true) {
  return vi.fn(async (method: string, path: string, body?: Record<string, unknown>) => {
    if (path === '/api/services') return withWaze ? [{ domain: 'waze_travel_time', services: { get_travel_times: {} } }] : [{ domain: 'light', services: {} }];
    if (path === '/api/config') return { country: 'SE' };
    if (path.startsWith('/api/services/waze_travel_time/get_travel_times')) {
      expect(method).toBe('POST');
      expect(body).toMatchObject({ origin: 'zone.home', region: 'eu', realtime: true });
      if (routes === null) throw new Error('Home Assistant 500');
      return { service_response: { routes } };
    }
    throw new Error(`unexpected ${path}`);
  });
}

describe('travel time', () => {
  it('returns the shortest route and caches it for ten minutes', async () => {
    let t = 0;
    const ha = fakeHa([{ duration: 23.4 }, { duration: 18.6 }]);
    const travel = createTravelTime({ haRequest: ha, now: () => t });
    expect(await travel.lookup('Music School, Exampleton')).toEqual({ available: true, minutes: 19 });
    await travel.lookup('music school, exampleton');
    expect(ha.mock.calls.filter(([, p]) => String(p).includes('get_travel_times'))).toHaveLength(1);
    t = 11 * 60_000;
    await travel.lookup('Music School, Exampleton');
    expect(ha.mock.calls.filter(([, p]) => String(p).includes('get_travel_times'))).toHaveLength(2);
  });

  it('is off without the Waze integration or a location', async () => {
    const ha = fakeHa([{ duration: 5 }], false);
    const travel = createTravelTime({ haRequest: ha, now: () => 0 });
    expect(await travel.lookup('Somewhere')).toEqual({ available: false, minutes: null });
    expect(await travel.lookup('  ')).toEqual({ available: false, minutes: null });
    expect(ha.mock.calls.some(([, p]) => String(p).includes('get_travel_times'))).toBe(false);
  });

  it('gives no minutes when Waze fails or finds no route', async () => {
    const travel = createTravelTime({ haRequest: fakeHa(null), now: () => 0 });
    expect(await travel.lookup('Nowhere')).toEqual({ available: true, minutes: null });
    expect(minutesFrom({ routes: [] })).toBeNull();
  });

  it('picks the Waze region from the country', () => {
    expect([regionFor('SE'), regionFor('AU'), regionFor('US'), regionFor('CA'), regionFor('')]).toEqual(['eu', 'au', 'us', 'na', 'eu']);
  });
});
