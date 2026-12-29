import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callHaService, haFetch } from '../api/ha-rest';
import { useWeather } from '../hooks/useWeather';
import { useWeatherForecast } from '../hooks/useWeatherForecast';
import { publishWeatherEntity, resolveWeatherEntity } from './entity';
import { useHourlyForecast } from './useHourlyForecast';

vi.mock('../config', () => ({ getConfig: () => ({ weather_entity: 'weather.configured' }) }));
vi.mock('../api/ha-rest', () => ({ hasToken: () => true, haFetch: vi.fn(), callHaService: vi.fn() }));

const state = (id: string, temperature: number, features = 3) => ({
  entity_id: id,
  state: 'sunny',
  attributes: { temperature, temperature_unit: '°C', supported_features: features },
});

function serve(entities: ReturnType<typeof state>[]) {
  vi.mocked(haFetch).mockImplementation(async (path: string) => {
    if (path === '/api/states') return entities;
    const found = entities.find((e) => path === `/api/states/${e.entity_id}`);
    if (!found) throw new Error('404');
    return found;
  });
}

beforeEach(() => {
  publishWeatherEntity('');
  vi.mocked(haFetch).mockReset();
  vi.mocked(callHaService).mockReset();
});

describe('resolveWeatherEntity', () => {
  it('uses the Settings pick over the configured entity', async () => {
    serve([state('weather.configured', 1), state('weather.picked', 2)]);
    publishWeatherEntity('weather.picked');
    expect((await resolveWeatherEntity())?.entity_id).toBe('weather.picked');
  });

  it('uses the configured entity when the pick is empty or missing', async () => {
    serve([state('weather.other', 1), state('weather.configured', 2)]);
    expect((await resolveWeatherEntity())?.entity_id).toBe('weather.configured');
    publishWeatherEntity('weather.gone');
    expect((await resolveWeatherEntity())?.entity_id).toBe('weather.configured');
  });

  it('otherwise finds the first entity with an hourly forecast', async () => {
    serve([state('weather.daily_only', 1, 1), state('weather.hourly', 2)]);
    expect((await resolveWeatherEntity())?.entity_id).toBe('weather.hourly');
  });

  it('returns null when there is no weather entity', async () => {
    serve([]);
    expect(await resolveWeatherEntity()).toBeNull();
  });
});

describe('changing the Settings pick', () => {
  it('refetches current, daily and hourly weather from the new entity', async () => {
    serve([state('weather.configured', 1), state('weather.picked', 25)]);
    vi.mocked(callHaService).mockImplementation(async (_domain, _service, data) => {
      const id = (data as { entity_id: string }).entity_id;
      const temperature = id === 'weather.picked' ? 25 : 1;
      return { service_response: { [id]: { forecast: [{ datetime: '2030-01-01T01:00:00+00:00', temperature }] } } };
    });
    const client = () => null;
    const { result } = renderHook(() => ({
      now: useWeather(client).weather?.temperature,
      day: useWeatherForecast()[0]?.tempHigh,
      hour: useHourlyForecast()[0]?.temperature,
    }));
    await waitFor(() => expect(result.current).toEqual({ now: 1, day: 1, hour: 1 }));
    act(() => publishWeatherEntity('weather.picked'));
    await waitFor(() => expect(result.current).toEqual({ now: 25, day: 25, hour: 25 }));
  });

  it('drops a slow answer for the previous pick', async () => {
    let release: (value: unknown) => void = () => {};
    vi.mocked(haFetch).mockImplementation((path: string) => (path.endsWith('weather.slow')
      ? new Promise((resolve) => { release = resolve; })
      : Promise.resolve(state('weather.picked', 25))));
    publishWeatherEntity('weather.slow');
    const client = () => null;
    const { result } = renderHook(() => useWeather(client));
    act(() => publishWeatherEntity('weather.picked'));
    await waitFor(() => expect(result.current.weather?.temperature).toBe(25));
    await act(async () => release(state('weather.slow', -5)));
    expect(result.current.weather?.temperature).toBe(25);
  });
});
