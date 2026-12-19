import { describe, expect, it } from 'vitest';
import { doorStatus, heatingStatus } from './door';

const at = (iso: string) => Date.parse(iso);
const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed?: string) => ({ entity_id, state, attributes, last_changed });

describe('door status (fork)', () => {
  it('alerts after the door has been open ten minutes', () => {
    const now = at('2026-12-19T20:00:00Z');
    const lock = st('lock.ytterdorr', 'unlocked');
    expect(doorStatus(lock, st('binary_sensor.door', 'on', {}, '2026-12-19T19:55:00Z'), now).alert).toBeNull();
    const open = doorStatus(lock, st('binary_sensor.door', 'on', {}, '2026-12-19T19:48:00Z'), now);
    expect(open).toMatchObject({ alert: 'open', open: true });
    expect(open.openFor).toBe(12 * 60_000);
  });

  it('treats a jammed lock as an alert and unknown states as not set up', () => {
    expect(doorStatus(st('lock.l', 'jammed'), undefined, 0)).toMatchObject({ lock: 'jammed', alert: 'jammed', open: null });
    expect(doorStatus(st('lock.l', 'unavailable'), st('binary_sensor.d', 'unavailable'), 0))
      .toMatchObject({ lock: null, open: null, alert: null });
  });
});

describe('heating status (fork)', () => {
  const indoor = st('sensor.indoor', '21.6');
  const target = st('number.target', '21');

  it('reads PumpSteer modes as storing, easing or steady', () => {
    const now = at('2026-12-19T12:00:00Z');
    const storing = heatingStatus(st('sensor.pumpsteer', '-3', { mode: 'preheating', status: 'ok', minutes_until_expensive: 90 }), indoor, target, now);
    expect(storing).toEqual({ kind: 'storing', diff: 0.6, expensiveAt: now + 90 * 60_000 });
    expect(heatingStatus(st('sensor.pumpsteer', '9', { mode: 'braking', status: 'ok' }), st('sensor.indoor', '20.6'), target, now))
      .toEqual({ kind: 'easing', diff: -0.4, expensiveAt: null });
    expect(heatingStatus(st('sensor.pumpsteer', '2', { mode: 'normal' }), indoor, target, now)?.kind).toBe('steady');
  });

  it('uses the holiday target and flags safe mode', () => {
    expect(heatingStatus(st('sensor.pumpsteer', '2', { mode: 'holiday', target_temperature: 17 }), st('sensor.indoor', '17.2'), target, 0))
      .toMatchObject({ kind: 'holiday', diff: 0.2 });
    expect(heatingStatus(st('sensor.pumpsteer', '2', { mode: 'safe_mode', status: 'safe_mode: no indoor' }), indoor, target, 0)?.kind).toBe('problem');
    expect(heatingStatus(undefined, indoor, target, 0)).toBeNull();
  });
});
