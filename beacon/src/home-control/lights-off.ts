/**
 * Fork: which of the picked lights are on, and the calls that turn them off.
 * One call per domain, because the server checks that every entity in a call
 * belongs to that call's domain. Pure, so it can be tested.
 */
import type { HaState } from './useHomeControl';

export function lightsOn(lights: string[], states: ReadonlyArray<Pick<HaState, 'entity_id' | 'state'>>): string[] {
  const on = new Set(states.filter((row) => row.state === 'on').map((row) => row.entity_id));
  return lights.filter((id) => on.has(id));
}

export function lightsOffCalls(ids: string[]): Array<{ domain: string; entityIds: string[] }> {
  const byDomain = new Map<string, string[]>();
  for (const id of ids) {
    const domain = id.split('.')[0];
    byDomain.set(domain, [...(byDomain.get(domain) ?? []), id]);
  }
  return [...byDomain].map(([domain, entityIds]) => ({ domain, entityIds }));
}
