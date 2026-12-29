import { describe, expect, it } from 'vitest';
import type { HaState } from './useHomeControl';
import { vacuumStatus } from './vacuum';

const ALL = 4 | 16 | 8192;
const vac = (state: string, attributes: Record<string, unknown> = {}): HaState => ({
  entity_id: 'vacuum.robot', state, attributes: { supported_features: ALL, ...attributes },
});
const battery = (state: string): HaState => ({ entity_id: 'sensor.robot_battery', state, attributes: {} });

describe('vacuumStatus', () => {
  it('offers the buttons that make sense for each state', () => {
    expect(vacuumStatus(vac('docked'))?.actions).toEqual(['start']);
    expect(vacuumStatus(vac('cleaning'))?.actions).toEqual(['pause', 'return_to_base']);
    expect(vacuumStatus(vac('paused'))?.actions).toEqual(['start', 'return_to_base']);
    expect(vacuumStatus(vac('returning'))?.actions).toEqual(['start']);
    expect(vacuumStatus(vac('error'))?.actions).toEqual(['start', 'return_to_base']);
    expect(vacuumStatus(vac('unavailable'))).toMatchObject({ kind: 'offline', actions: [] });
  });

  it('leaves out what the vacuum cannot do', () => {
    expect(vacuumStatus(vac('cleaning', { supported_features: 8192 }))?.actions).toEqual([]);
  });

  it('reads the battery from its sensor, then the old attribute', () => {
    expect(vacuumStatus(vac('docked', { battery_level: 40 }), battery('87.6'))?.battery).toBe(88);
    expect(vacuumStatus(vac('docked', { battery_level: 40 }), battery('unavailable'))?.battery).toBe(40);
    expect(vacuumStatus(vac('docked'))?.battery).toBeNull();
  });

  it('gives the reason only when it is stuck', () => {
    expect(vacuumStatus(vac('error', { error: 'main_brush_jammed' }))?.problem).toBe('Main brush jammed');
    expect(vacuumStatus(vac('error', { status: 'Error' }))?.problem).toBe('');
    expect(vacuumStatus(vac('cleaning', { status: 'Cleaning' }))?.problem).toBe('');
    expect(vacuumStatus(undefined)).toBeNull();
  });
});
