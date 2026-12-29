import { describe, expect, it } from 'vitest';
import { attentionItems, OFFLINE_AFTER_MS, trackMissing, watchedEntities } from './attention';
import { lightsOffCalls, lightsOn } from './lights-off';
import { normalizeHomeControl } from './settings';
import type { HaState } from './useHomeControl';

const NOW = Date.parse('2027-02-10T12:00:00Z');
const row = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, minutesAgo = 60): HaState => ({
  entity_id, state, attributes, last_changed: new Date(NOW - minutesAgo * 60_000).toISOString(),
});
const settings = normalizeHomeControl({
  lights: ['light.kitchen'],
  indoorTemp: 'sensor.indoor',
  heatingStatus: 'sensor.pumpsteer',
  lock: 'lock.front',
  vacuum: 'vacuum.robot',
  watch: ['sensor.indoor_battery', 'sensor.front_battery'],
});
const fine = [
  row('light.kitchen', 'on'),
  row('sensor.indoor', '21.2', { friendly_name: 'Living room' }),
  row('sensor.pumpsteer', '2', { mode: 'normal', status: 'ok' }),
  row('lock.front', 'locked'),
  row('vacuum.robot', 'docked'),
  row('sensor.indoor_battery', '80', { device_class: 'battery', friendly_name: 'Living room battery' }),
  row('sensor.front_battery', '3', { device_class: 'battery' }),
];
const check = (changes: HaState[] = [], gone: string[] = [], missing: Record<string, number> = {}) => {
  const states = Object.fromEntries([...fine, ...changes].map((s) => [s.entity_id, s]));
  for (const id of gone) delete states[id];
  return attentionItems(settings, states, missing, NOW);
};

describe('attentionItems', () => {
  it('says nothing when all is well, and never mentions the lock battery', () => {
    expect(check()).toEqual([]);
    expect(watchedEntities(settings)).not.toContain('sensor.front_battery');
  });

  it('ignores lights', () => {
    expect(check([row('light.kitchen', 'unavailable')])).toEqual([]);
  });

  it('reports a sensor offline only after ten minutes', () => {
    const down = (minutes: number) => check([row('sensor.indoor', 'unavailable', { friendly_name: 'Living room' }, minutes)]);
    expect(down(9)).toEqual([]);
    expect(down(11)).toEqual([{ kind: 'offline', entityId: 'sensor.indoor', name: 'Living room' }]);
  });

  it('reports a sensor Home Assistant no longer lists', () => {
    expect(check([], ['sensor.indoor'])).toEqual([]);
    expect(check([], ['sensor.indoor'], { 'sensor.indoor': NOW - OFFLINE_AFTER_MS })).toMatchObject([{ kind: 'offline', name: 'Indoor' }]);
  });

  it('reports a low battery, a stuck vacuum and heating that is not steering', () => {
    expect(check([
      row('sensor.indoor_battery', '15', { device_class: 'battery', friendly_name: 'Living room battery' }),
      row('vacuum.robot', 'error', { error: 'Wheels stuck' }),
      row('sensor.pumpsteer', '2', { mode: 'safe_mode' }),
    ])).toMatchObject([
      { kind: 'heating' },
      { kind: 'vacuum', detail: 'Wheels stuck' },
      { kind: 'battery', name: 'Living room battery', detail: '15%' },
    ]);
  });
});

describe('trackMissing', () => {
  it('keeps the first time and forgets what comes back', () => {
    const first = trackMissing(['sensor.a', 'sensor.b'], {}, {}, 100);
    expect(trackMissing(['sensor.a', 'sensor.b'], { 'sensor.b': row('sensor.b', '1') }, first, 200)).toEqual({ 'sensor.a': 100 });
  });
});

describe('lights off', () => {
  it('counts only picked lights that are on, one call per domain', () => {
    const on = lightsOn(['light.a', 'switch.b', 'light.c', 'light.d'], [
      row('light.a', 'on'), row('switch.b', 'on'), row('light.c', 'off'), row('light.d', 'on'), row('light.other', 'on'),
    ]);
    expect(on).toEqual(['light.a', 'switch.b', 'light.d']);
    expect(lightsOffCalls(on)).toEqual([
      { domain: 'light', entityIds: ['light.a', 'light.d'] },
      { domain: 'switch', entityIds: ['switch.b'] },
    ]);
  });
});
