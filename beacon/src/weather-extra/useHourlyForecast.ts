import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { callHaService, hasToken } from '../api/ha-rest';
import { getWeatherEntity, resolveWeatherEntity, subscribeWeatherEntity } from './entity';
import { supportsHourly, type HourlyForecast } from './rain';

export async function fetchHourly(entityId: string): Promise<HourlyForecast[]> {
  const result = await callHaService('weather', 'get_forecasts', { entity_id: entityId, type: 'hourly' }, true) as
    { service_response?: Record<string, { forecast: HourlyForecast[] }> } | null;
  const response = (result?.service_response ?? result) as Record<string, { forecast?: HourlyForecast[] }> | null;
  return response?.[entityId]?.forecast ?? [];
}

/** Hourly forecast for the dashboard, refreshed every 30 minutes. */
export function useHourlyForecast(): HourlyForecast[] {
  const [hours, setHours] = useState<HourlyForecast[]>([]);
  const picked = useSyncExternalStore(subscribeWeatherEntity, getWeatherEntity, getWeatherEntity);
  const load = useCallback(async () => {
    if (!hasToken()) return;
    // A slow answer for the previous pick must not replace the new one.
    const stale = () => getWeatherEntity() !== picked;
    try {
      const entity = await resolveWeatherEntity();
      const next = entity && supportsHourly(entity.attributes) ? await fetchHourly(entity.entity_id) : [];
      if (!stale()) setHours(next);
    } catch {
      if (!stale()) setHours([]);
    }
  }, [picked]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30 * 60 * 1000);
    return () => clearInterval(timer);
  }, [load]);
  return hours;
}
