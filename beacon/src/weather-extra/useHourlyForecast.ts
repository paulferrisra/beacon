import { useCallback, useEffect, useState } from 'react';
import { callHaService, haFetch, hasToken } from '../api/ha-rest';
import { getConfig } from '../config';
import { supportsHourly, type HourlyForecast } from './rain';

interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

/**
 * The configured weather entity when it has an hourly forecast, otherwise
 * the first weather entity that does, otherwise the first one at all.
 */
export async function resolveWeatherEntity(): Promise<HaState | null> {
  const configured = getConfig().weather_entity;
  if (configured) {
    try {
      const state = await haFetch(`/api/states/${configured}`) as HaState | null;
      if (state && supportsHourly(state.attributes)) return state;
    } catch { /* fall through */ }
  }
  const states = await haFetch('/api/states') as HaState[];
  const weather = (states ?? []).filter((s) => s.entity_id.startsWith('weather.'));
  return weather.find((s) => supportsHourly(s.attributes)) ?? weather[0] ?? null;
}

export async function fetchHourly(entityId: string): Promise<HourlyForecast[]> {
  const result = await callHaService('weather', 'get_forecasts', { entity_id: entityId, type: 'hourly' }, true) as
    { service_response?: Record<string, { forecast: HourlyForecast[] }> } | null;
  const response = (result?.service_response ?? result) as Record<string, { forecast?: HourlyForecast[] }> | null;
  return response?.[entityId]?.forecast ?? [];
}

/** Hourly forecast for the dashboard, refreshed every 30 minutes. */
export function useHourlyForecast(): HourlyForecast[] {
  const [hours, setHours] = useState<HourlyForecast[]>([]);
  const load = useCallback(async () => {
    if (!hasToken()) return;
    try {
      const entity = await resolveWeatherEntity();
      if (entity && supportsHourly(entity.attributes)) setHours(await fetchHourly(entity.entity_id));
    } catch {
      setHours([]);
    }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30 * 60 * 1000);
    return () => clearInterval(timer);
  }, [load]);
  return hours;
}
