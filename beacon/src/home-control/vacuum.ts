/**
 * Fork: the robot vacuum, worked out from Home Assistant states. Works with
 * the Roborock and Xiaomi Home integrations. Pure, so it can be tested.
 */
import type { HaState } from './useHomeControl';

/** The only services Beacon sends. The server refuses anything else. */
export type VacuumAction = 'start' | 'pause' | 'return_to_base';

export type VacuumKind = 'cleaning' | 'docked' | 'idle' | 'paused' | 'returning' | 'error' | 'offline';

export interface VacuumStatus {
  kind: VacuumKind;
  /** Percent, or null when nothing reports it. */
  battery: number | null;
  /** The vacuum's own words for what's wrong, when it gives any. */
  problem: string;
  actions: VacuumAction[];
}

/** VacuumEntityFeature bits in Home Assistant. */
const PAUSE = 4;
const RETURN_HOME = 16;
const START = 8192;

function percent(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : null;
}

function problemText(attrs: Record<string, unknown>): string {
  for (const key of ['error', 'status']) {
    const value = attrs[key];
    if (typeof value !== 'string') continue;
    const text = value.trim().replace(/_/g, ' ');
    if (text && !/^(no error|none|error|ok)$/i.test(text)) return text.charAt(0).toUpperCase() + text.slice(1);
  }
  return '';
}

export function vacuumStatus(vacuum: HaState | undefined, batterySensor?: HaState): VacuumStatus | null {
  if (!vacuum) return null;
  const attrs = vacuum.attributes ?? {};
  const known = ['cleaning', 'docked', 'idle', 'paused', 'returning', 'error'];
  const kind = (known.includes(vacuum.state) ? vacuum.state
    : vacuum.state === 'unavailable' || vacuum.state === 'unknown' ? 'offline' : 'idle') as VacuumKind;

  const features = Number(attrs.supported_features) || 0;
  const can = (bit: number) => (features & bit) === bit;
  const actions: VacuumAction[] = [];
  if (kind !== 'offline') {
    if (kind === 'cleaning') {
      if (can(PAUSE)) actions.push('pause');
    } else if (can(START)) actions.push('start');
    if (kind !== 'docked' && kind !== 'returning' && can(RETURN_HOME)) actions.push('return_to_base');
  }
  return {
    kind,
    battery: percent(batterySensor?.state) ?? percent(attrs.battery_level),
    problem: kind === 'error' ? problemText(attrs) : '',
    actions,
  };
}
