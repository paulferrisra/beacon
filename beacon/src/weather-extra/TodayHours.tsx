import { useMemo } from 'react';
import { Droplets } from 'lucide-react';
import { useTranslation } from '../i18n';
import { weatherIcon } from '../types/weather-icons';
import { isWetHour, type HourlyForecast } from './rain';

/** Fork: the next 12 hours, always shown above the 7-day forecast. */
export function TodayHours({ hours }: { hours: HourlyForecast[] }) {
  const { t } = useTranslation();
  const upcoming = useMemo(() => {
    const from = Date.now() - 60 * 60 * 1000;
    return hours
      .filter((hour) => new Date(hour.datetime).getTime() > from)
      .slice(0, 12);
  }, [hours]);
  if (upcoming.length === 0) return null;
  return (
    <section className="weather-forecast weather-today">
      <h2 className="weather-forecast-title">{t('weather.nextHours')}</h2>
      <div className="weather-hourly-scroll">
        {upcoming.map((hour) => {
          const wet = isWetHour(hour);
          const amount = typeof hour.precipitation === 'number' && hour.precipitation > 0 ? hour.precipitation : null;
          return (
            <div key={hour.datetime} className={`weather-hourly-card ${wet ? 'weather-hourly-card--wet' : ''}`}>
              <span className="weather-hourly-time">
                {new Date(hour.datetime).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="weather-hourly-icon">{weatherIcon(hour.condition ?? '')}</span>
              {typeof hour.temperature === 'number' && (
                <span className="weather-hourly-temp">{Math.round(hour.temperature)}°</span>
              )}
              {(amount != null || hour.precipitation_probability != null) && (
                <span className="weather-hourly-precip">
                  <Droplets size={12} />{' '}
                  {amount != null ? `${amount.toLocaleString('sv-SE', { maximumFractionDigits: 1 })} mm` : `${hour.precipitation_probability}%`}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
