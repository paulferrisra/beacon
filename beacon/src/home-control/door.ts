/**
 * Fork: front door and heating status, worked out from Home Assistant states.
 * Pure, so it can be tested.
 */
import type { HaState } from './useHomeControl';

export const DOOR_OPEN_ALERT_MS = 10 * 60_000;

export interface DoorStatus {
  /** null when the lock isn't set up or isn't answering. */
  lock: 'locked' | 'unlocked' | 'locking' | 'unlocking' | 'jammed' | null;
  /** null when there's no door sensor. */
  open: boolean | null;
  /** How long the door has been open, in ms. */
  openFor: number;
  /** Show the banner on every page. */
  alert: 'open' | 'jammed' | null;
}

function since(state: HaState | undefined, now: number): number {
  const at = state?.last_changed ? Date.parse(state.last_changed) : NaN;
  return Number.isFinite(at) ? Math.max(0, now - at) : 0;
}

export function doorStatus(
  lock: HaState | undefined,
  door: HaState | undefined,
  now: number,
): DoorStatus {
  const lockState = lock && ['locked', 'unlocked', 'locking', 'unlocking', 'jammed'].includes(lock.state)
    ? lock.state as DoorStatus['lock']
    : lock?.state === 'open' ? 'unlocked' : null;
  const open = door && (door.state === 'on' || door.state === 'off') ? door.state === 'on' : null;
  const openFor = open ? since(door, now) : 0;
  return {
    lock: lockState,
    open,
    openFor,
    alert: lockState === 'jammed' ? 'jammed' : open && openFor >= DOOR_OPEN_ALERT_MS ? 'open' : null,
  };
}

export type HeatingKind = 'storing' | 'easingSoon' | 'easing' | 'warmAhead' | 'steady' | 'holiday' | 'summer' | 'problem';

export interface HeatingStatus {
  kind: HeatingKind;
  /** Indoor minus target, °C. null when either is missing. */
  diff: number | null;
  /** When dear power starts, for storing and easingSoon. */
  expensiveAt: number | null;
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : NaN;
}

/** PumpSteer's sensor.pumpsteer: the `mode` and `status` attributes. */
export function heatingStatus(
  controller: HaState | undefined,
  indoor: HaState | undefined,
  target: HaState | undefined,
  now: number,
): HeatingStatus | null {
  if (!controller) return null;
  const attrs = controller.attributes ?? {};
  const mode = typeof attrs.mode === 'string' ? attrs.mode : '';
  const status = typeof attrs.status === 'string' ? attrs.status : '';

  let kind: HeatingKind;
  if (controller.state === 'unavailable' || status.startsWith('error') || status.startsWith('safe_mode') || mode === 'safe_mode') kind = 'problem';
  else if (mode === 'preheating') kind = 'storing';
  else if (mode === 'pre_braking') kind = 'easingSoon';
  else if (mode === 'braking' || mode === 'brake_hold') kind = 'easing';
  else if (mode === 'precool') kind = 'warmAhead';
  else if (mode === 'holiday') kind = 'holiday';
  else if (mode === 'summer_mode') kind = 'summer';
  else kind = 'steady';

  const indoorValue = Number.isFinite(num(indoor?.state)) ? num(indoor?.state) : num(attrs.indoor_temperature);
  const targetValue = Number.isFinite(num(attrs.target_temperature)) ? num(attrs.target_temperature) : num(target?.state);
  const diff = Number.isFinite(indoorValue) && Number.isFinite(targetValue)
    ? Math.round((indoorValue - targetValue) * 10) / 10
    : null;

  const minutes = num(attrs.minutes_until_expensive);
  const expensiveAt = (kind === 'storing' || kind === 'easingSoon') && Number.isFinite(minutes) && minutes > 0
    ? now + minutes * 60_000
    : null;

  return { kind, diff, expensiveAt };
}
