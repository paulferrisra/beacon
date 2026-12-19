/**
 * Fork: rain outlook for the rest of today from Home Assistant's hourly
 * forecast. Met.no gives precipitation in mm; some providers also give a
 * probability. Either one counts.
 */

export interface HourlyForecast {
  datetime: string;
  condition?: string;
  temperature?: number;
  precipitation?: number | null;
  precipitation_probability?: number | null;
  wind_speed?: number;
}

export interface RainSpan {
  start: number;
  /** End of the last wet hour. */
  end: number;
}

export const RAIN_MM = 0.2;
export const RAIN_PROBABILITY = 50;

export function isWetHour(hour: HourlyForecast): boolean {
  if (typeof hour.precipitation === 'number' && hour.precipitation >= RAIN_MM) return true;
  if (typeof hour.precipitation_probability === 'number' && hour.precipitation_probability >= RAIN_PROBABILITY) return true;
  return hour.condition === 'rainy' || hour.condition === 'pouring' || hour.condition === 'snowy-rainy';
}

/**
 * First run of wet hours between now and `until`, merging gaps of one dry
 * hour so a shower that pauses doesn't read as two. Null when it stays dry.
 */
export function rainToday(hours: readonly HourlyForecast[], now: number, until: number): RainSpan | null {
  const HOUR = 60 * 60 * 1000;
  const wet = hours
    .map((hour) => ({ start: new Date(hour.datetime).getTime(), wet: isWetHour(hour) }))
    .filter((hour) => Number.isFinite(hour.start) && hour.start + HOUR > now && hour.start < until)
    .sort((a, b) => a.start - b.start);
  let span: RainSpan | null = null;
  for (const hour of wet) {
    if (!hour.wet) continue;
    if (!span) {
      span = { start: Math.max(hour.start, now), end: hour.start + HOUR };
    } else if (hour.start - span.end <= HOUR) {
      span.end = hour.start + HOUR;
    } else {
      break;
    }
  }
  return span;
}

/** weather entities report supported_features; 2 is the hourly forecast. */
export function supportsHourly(attributes: Record<string, unknown> | undefined): boolean {
  const features = Number(attributes?.supported_features ?? 0);
  return (features & 2) === 2;
}
