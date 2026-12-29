/**
 * Fork: which weather entity Beacon shows. Settings → Integrations → Weather
 * Entity is published here once, so the top bar, calendar, dashboard card and
 * Weather page all read the same one and refetch when it changes.
 */
import { haFetch } from '../api/ha-rest';
import { getConfig } from '../config';
import { supportsHourly } from './rain';

export interface WeatherEntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

type Listener = () => void;

let current = '';
const listeners = new Set<Listener>();

export function publishWeatherEntity(value: unknown): void {
  const next = typeof value === 'string' ? value.trim() : '';
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

/** The entity picked in Settings. Empty means automatic. */
export function getWeatherEntity(): string {
  return current;
}

export function subscribeWeatherEntity(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The Settings pick, then the add-on configuration. */
function preferredEntities(): string[] {
  return [...new Set([current, getConfig().weather_entity])].filter((id) => id?.startsWith('weather.'));
}

export function preferredWeatherEntity(): string {
  return preferredEntities()[0] ?? '';
}

/**
 * The first preferred entity that exists, otherwise the first weather entity
 * with an hourly forecast, otherwise the first one at all.
 */
export async function resolveWeatherEntity(): Promise<WeatherEntityState | null> {
  for (const id of preferredEntities()) {
    try {
      const state = await haFetch(`/api/states/${id}`) as WeatherEntityState | null;
      if (state) return { ...state, entity_id: id };
    } catch { /* doesn't exist, try the next */ }
  }
  const states = await haFetch('/api/states') as WeatherEntityState[];
  const weather = (states ?? []).filter((s) => s.entity_id.startsWith('weather.'));
  return weather.find((s) => supportsHourly(s.attributes)) ?? weather[0] ?? null;
}
