import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import { ForecastDay } from '../types';
import { callHaService, hasToken } from '../api/ha-rest';
import { getWeatherEntity, resolveWeatherEntity, subscribeWeatherEntity } from '../weather-extra/entity';
import { DEMO_FORECAST } from '../demo/fixtures';
import { isDemoMode } from '../demo/mode';

const REFRESH_INTERVAL = 30 * 60 * 1000; // 30 minutes

/**
 * Fetches a 7-day daily weather forecast from Home Assistant.
 * Auto-discovers the weather entity if none is configured.
 */
export function useWeatherForecast(): ForecastDay[] {
  const demo = isDemoMode();
  const [forecast, setForecast] = useState<ForecastDay[]>(demo ? DEMO_FORECAST : []);

  const picked = useSyncExternalStore(subscribeWeatherEntity, getWeatherEntity, getWeatherEntity);

  const fetchForecast = useCallback(async () => {
    if (demo || !hasToken()) return;

    try {
      const entity = await resolveWeatherEntity();
      if (!entity) return;
      const entityId = entity.entity_id;

      const result = (await callHaService(
        'weather',
        'get_forecasts',
        { entity_id: entityId, type: 'daily' },
        true,
      )) as Record<string, unknown>;

      // Response shape: { service_response: { "weather.xxx": { forecast: [...] } } }
      // or in add-on proxy mode the wrapper may already unwrap service_response
      const outer =
        (result as { service_response?: Record<string, unknown> })
          .service_response ?? result;
      const entityData = outer[entityId] as
        | { forecast?: Array<Record<string, unknown>> }
        | undefined;
      const raw = entityData?.forecast ?? [];

      const days: ForecastDay[] = raw.map((f) => ({
        date: (f.datetime as string).slice(0, 10), // "2026-03-29"
        condition: (f.condition as string) ?? 'sunny',
        tempHigh: (f.temperature as number) ?? 0,
        tempLow: (f.templow as number) ?? 0,
      }));

      if (getWeatherEntity() === picked) setForecast(days);
    } catch {
      // Silently ignore — weather is supplementary
    }
  }, [demo, picked]);

  useEffect(() => {
    fetchForecast();
    const interval = setInterval(fetchForecast, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchForecast]);

  return forecast;
}
