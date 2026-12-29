import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import { HomeAssistantClient } from '../api/homeassistant';
import { WeatherData } from '../types';
import { hasToken } from '../api/ha-rest';
import { DEMO_WEATHER } from '../demo/fixtures';
import { isDemoMode } from '../demo/mode';
import { getWeatherEntity, preferredWeatherEntity, resolveWeatherEntity, subscribeWeatherEntity } from '../weather-extra/entity';

const REFRESH_INTERVAL = 10 * 60 * 1000; // 10 minutes

export function useWeather(getClient: () => HomeAssistantClient | null) {
  const demo = isDemoMode();
  const [weather, setWeather] = useState<WeatherData | null>(demo ? DEMO_WEATHER : null);
  const [error, setError] = useState<string | null>(null);

  const picked = useSyncExternalStore(subscribeWeatherEntity, getWeatherEntity, getWeatherEntity);

  const fetchWeather = useCallback(async () => {
    if (demo) return;
    const client = getClient();
    const stale = () => getWeatherEntity() !== picked;

    // Try WebSocket client first
    if (client?.isConnected) {
      try {
        const data = await client.getWeather(preferredWeatherEntity());
        if (stale()) return;
        setWeather(data);
        setError(null);
        return;
      } catch (err) {
        if (stale()) return;
        setError(err instanceof Error ? err.message : 'Failed to fetch weather');
      }
    }

    // Fall back to REST API (proxy mode)
    if (hasToken()) {
      try {
        const entity = await resolveWeatherEntity();
        if (stale()) return;

        if (entity && typeof entity.attributes.temperature === 'number') {
          const attrs = entity.attributes;
          setWeather({
            temperature: entity.attributes.temperature,
            temperatureUnit: (attrs.temperature_unit as string) ?? '°F',
            condition: entity.state,
            humidity: attrs.humidity as number | undefined,
            windSpeed: attrs.wind_speed as number | undefined,
            forecast: [], // forecast requires a separate service call
          });
          setError(null);
        } else {
          setWeather(null);
        }
      } catch (err) {
        if (stale()) return;
        setError(err instanceof Error ? err.message : 'Failed to fetch weather');
      }
    }
  }, [demo, getClient, picked]);

  useEffect(() => {
    fetchWeather();
    const interval = setInterval(fetchWeather, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchWeather]);

  return { weather, error, refresh: fetchWeather };
}
