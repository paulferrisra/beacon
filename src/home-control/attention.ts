/**
 * Fork: what the dashboard's "something's wrong" line says. Watches the
 * entities the Home page depends on, plus any picked under Settings → Home
 * page → Also watch. Lights are left out: one switched off at the wall is
 * normal. The lock's battery is left out too, because the lock's own app
 * covers it. Pure, so it can be tested.
 */
import { heatingStatus } from './door';
import type { HomeControlSettings } from './settings';
import type { HaState } from './useHomeControl';
import { vacuumStatus } from './vacuum';

/** A restart or a dropped signal isn't news. */
export const OFFLINE_AFTER_MS = 10 * 60_000;
export const LOW_BATTERY = 15;

export type AttentionKind = 'offline' | 'battery' | 'heating' | 'vacuum';

export interface AttentionItem {
  kind: AttentionKind;
  entityId: string;
  /** Home Assistant's name for it. */
  name: string;
  /** Battery percent, or the vacuum's own words. */
  detail?: string;
}

function isLockBattery(id: string, lock: string): boolean {
  return Boolean(lock) && id === `sensor.${lock.split('.')[1]}_battery`;
}

export function watchedEntities(settings: HomeControlSettings): string[] {
  const ids = [
    settings.indoorTemp,
    settings.heatingStatus,
    settings.heatingTarget,
    settings.priceSensor,
    settings.lock,
    settings.doorSensor,
    settings.vacuum,
    ...settings.watch,
  ].filter((id) => id && !isLockBattery(id, settings.lock));
  return [...new Set(ids)];
}

function nameOf(id: string, state: HaState | undefined): string {
  const name = state?.attributes?.friendly_name;
  if (typeof name === 'string' && name.trim()) return name.trim();
  const words = (id.split('.')[1] ?? id).replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * `missingSince`: when each entity was first absent from Home Assistant's
 * list. An entity that is there but not answering carries its own time.
 */
export function attentionItems(
  settings: HomeControlSettings,
  states: Record<string, HaState>,
  missingSince: Record<string, number>,
  now: number,
): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const id of watchedEntities(settings)) {
    const state = states[id];
    const down = !state || state.state === 'unavailable' || state.state === 'unknown';
    if (down) {
      const changed = state?.last_changed ? Date.parse(state.last_changed) : NaN;
      const from = state ? changed : missingSince[id] ?? now;
      if (Number.isFinite(from) && now - from >= OFFLINE_AFTER_MS) {
        out.push({ kind: 'offline', entityId: id, name: nameOf(id, state) });
      }
      continue;
    }
    if (id === settings.heatingStatus) {
      if (heatingStatus(state, undefined, undefined, now)?.kind === 'problem') out.push({ kind: 'heating', entityId: id, name: nameOf(id, state) });
    } else if (id === settings.vacuum) {
      const vacuum = vacuumStatus(state);
      if (vacuum?.kind === 'error') out.push({ kind: 'vacuum', entityId: id, name: nameOf(id, state), detail: vacuum.problem });
    } else if (state.attributes?.device_class === 'battery') {
      const level = Number(state.state);
      // A battery sensor is a percentage; a battery binary_sensor is on when low.
      const low = id.startsWith('binary_sensor.') ? state.state === 'on' : Number.isFinite(level) && level <= LOW_BATTERY;
      if (low) out.push({ kind: 'battery', entityId: id, name: nameOf(id, state), detail: Number.isFinite(level) ? `${Math.round(level)}%` : undefined });
    }
  }
  return out;
}

/** Keep the first time each watched entity went missing; forget the ones that are back. */
export function trackMissing(
  ids: string[],
  states: Record<string, HaState>,
  before: Record<string, number>,
  now: number,
): Record<string, number> {
  return Object.fromEntries(ids.filter((id) => !states[id]).map((id) => [id, before[id] ?? now]));
}
