import { format } from 'date-fns';
import { DashboardCardProps } from '../../types/dashboard-cards';
import { weatherIcon, conditionLabel } from '../../types/weather-icons';
import { useTranslation } from '../../i18n';
import { useHourlyForecast } from '../../weather-extra/useHourlyForecast';
import { rainToday } from '../../weather-extra/rain';
export function ClockWeatherCard({ context }: DashboardCardProps) {
  const { t, dateLocale } = useTranslation();
  const {
    now,
    timeFormat,
    weather,
    onWeatherClick,
    selectedDate,
    isViewingToday,
    goToPreviousDay,
    goToNextDay,
    goToToday,
  } = context;
  const timeString = format(now, timeFormat === '24h' ? 'HH:mm' : 'h:mm a', { locale: dateLocale });
  const dateString = format(now, 'EEEE, MMMM d', { locale: dateLocale });
  // Fork: when it rains today, from the hourly forecast.
  const hourly = useHourlyForecast();
  const endOfDay = new Date(now);
  endOfDay.setHours(24, 0, 0, 0);
  const rain = hourly.length > 0 ? rainToday(hourly, now.getTime(), endOfDay.getTime()) : undefined;
  const hourLabel = (ms: number) => format(ms, 'HH');
  let rainText: string | null = null;
  if (rain === null) rainText = t('weather.dryToday');
  else if (rain) {
    rainText = rain.start <= now.getTime()
      ? t('weather.rainUntil', { end: hourLabel(rain.end) })
      : t('weather.rainSpan', { start: hourLabel(rain.start), end: hourLabel(rain.end) });
  }

  // Fork: today's high and low, and the next few hours at three-hour steps.
  const todayForecast = weather?.forecast?.[0];
  const upcoming = hourly
    .filter((hour) => Date.parse(hour.datetime) > now.getTime())
    .filter((_, i) => i % 3 === 0)
    .slice(0, 4);

  return (
    <header className="dash-topbar">
      <div className="dash-topbar-left">
        <span className="dash-topbar-time">{timeString}</span>
        <div className="dash-topbar-date-nav">
          <button
            type="button"
            className="dash-day-nav-btn"
            onClick={goToPreviousDay}
            aria-label={t('dashboard.previousDay')}
          >
            ‹
          </button>
          <span className="dash-topbar-date">
            {isViewingToday ? dateString : format(selectedDate, 'EEEE, MMMM d', { locale: dateLocale })}
          </span>
          <button
            type="button"
            className="dash-day-nav-btn"
            onClick={goToNextDay}
            aria-label={t('dashboard.nextDay')}
          >
            ›
          </button>
          {!isViewingToday && (
            <button type="button" className="dash-day-nav-today" onClick={goToToday}>
              {t('common.today')}
            </button>
          )}
        </div>
      </div>
      {weather && (
        <div
          className={`dash-topbar-weather ${onWeatherClick ? 'dash-topbar-weather--clickable' : ''}`}
          onClick={onWeatherClick}
          role={onWeatherClick ? 'button' : undefined}
          tabIndex={onWeatherClick ? 0 : undefined}
          onKeyDown={onWeatherClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onWeatherClick(); } : undefined}
        >
          <span className="dash-topbar-weather-icon">{weatherIcon(weather.condition)}</span>
          <span className="dash-topbar-weather-temp">{Math.round(weather.temperature)}°</span>
          <span className="dash-topbar-weather-text">
            <span className="dash-topbar-weather-cond">{conditionLabel(weather.condition, t)}</span>
            {todayForecast && Number.isFinite(todayForecast.tempHigh) && Number.isFinite(todayForecast.tempLow) && (
              <span className="dash-topbar-weather-hilo">
                {t('weather.highLow', { high: Math.round(todayForecast.tempHigh), low: Math.round(todayForecast.tempLow) })}
              </span>
            )}
            {rainText && (
              <span className={`dash-topbar-weather-rain ${rain ? 'dash-topbar-weather-rain--wet' : ''}`}>{rainText}</span>
            )}
          </span>
          {upcoming.length > 0 && (
            <span className="dash-topbar-weather-hours" aria-hidden="true">
              {upcoming.map((hour) => (
                <span key={hour.datetime} className="dash-topbar-weather-hour">
                  <span className="dash-topbar-weather-hour-time">{hourLabel(Date.parse(hour.datetime))}</span>
                  <span className="dash-topbar-weather-hour-icon">{weatherIcon(hour.condition ?? '')}</span>
                  <span className="dash-topbar-weather-hour-temp">
                    {typeof hour.temperature === 'number' ? `${Math.round(hour.temperature)}°` : '–'}
                  </span>
                </span>
              ))}
            </span>
          )}
        </div>
      )}
    </header>
  );
}
