import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Car } from 'lucide-react';
import { callBeaconAction } from '../../api/ha-rest';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import type { FamilyMember } from '../../types/family';
import type { CalendarEvent } from '../../types';
import { useTranslation } from '../../i18n';
import { rideKids, ridesFor } from '../../../lib/rides.cjs';
import { ridesLine } from '../../rides/RidePicker';
import { useRides } from '../../rides/useRides';
import { leaveAdvice, pickNextUp, TRAVEL_LOOKAHEAD_MIN } from '../../today/model';

function memberFor(event: CalendarEvent, members: FamilyMember[], byMember: Map<string, CalendarEvent[]>): FamilyMember | undefined {
  return members.find((m) => m.calendar_entity === event.calendarId || m.additional_calendar_entities?.includes(event.calendarId))
    ?? members.find((m) => byMember.get(m.id)?.some((e) => e.id === event.id));
}

/** Drive minutes from home to `place`, or null (no Waze integration, no route). */
function useDriveMinutes(place: string | null): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    setMinutes(null);
    if (!place) return;
    let cancelled = false;
    const load = () => callBeaconAction('/beacon-action/travel-time', { destination: place })
      .then((data) => {
        const value = (data as { minutes?: unknown } | null)?.minutes;
        if (!cancelled) setMinutes(typeof value === 'number' ? value : null);
      })
      .catch(() => {});
    load();
    // The server caches for ten minutes; ask again so traffic changes show.
    const timer = setInterval(load, 10 * 60_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [place]);
  return minutes;
}

/**
 * Fork: the next thing on today, big – who, what, when, and a minutes
 * countdown once it's within 90 minutes. Shows what's on now when nothing
 * else is coming.
 */
export function NextUpCard({ context }: DashboardCardProps) {
  const { t, dateLocale } = useTranslation();
  const { now, events, members, byMember, timeFormat, onEventClick } = context;
  const next = pickNextUp(events, now);
  const rides = useRides();
  const place = next && !next.now && next.minutes <= TRAVEL_LOOKAHEAD_MIN ? next.event.location?.trim() || null : null;
  const drive = useDriveMinutes(place);
  if (!next) {
    // Fork: with nothing on today at all the calendar already says so; say it once.
    const today = new Date(now);
    const anyToday = events.some((e) => {
      const start = new Date(e.start);
      return start.getFullYear() === today.getFullYear() && start.getMonth() === today.getMonth() && start.getDate() === today.getDate();
    });
    if (!anyToday) return null;
    return <section className="next-up next-up--empty">{t('nextUp.nothing')}</section>;
  }

  const { event } = next;
  const member = memberFor(event, members, byMember);
  const color = member?.color ?? event.color;
  const clock = (iso: string) => format(new Date(iso), timeFormat === '24h' ? 'HH:mm' : 'h:mm a', { locale: dateLocale });
  const label = next.now ? t('nextUp.onNow') : t('nextUp.next');
  const lifts = rideKids(event, members).length > 0 ? ridesFor(event, rides, members) : {};
  const meta = [`${clock(event.start)}–${clock(event.end)}`, event.location, ridesLine(next.now ? { home: lifts.home } : lifts, members, t)].filter(Boolean).join(' · ');
  const soon = !next.now && next.minutes <= 90;

  const body = (
    <>
      <span className="next-up-text">
        <span className="next-up-label">{member ? `${label} · ${member.name}` : label}</span>
        <span className="next-up-title">{event.title}</span>
        <span className="next-up-row">
        <span className="next-up-meta">{meta}</span>
        {place && drive !== null && (() => {
          const advice = leaveAdvice(Date.parse(event.start), drive, now.getTime());
          const text = advice.kind === 'now' ? t('nextUp.leaveNow')
            : advice.kind === 'in' ? t('nextUp.leaveIn', { minutes: advice.minutes })
              : t('nextUp.leaveAt', { time: format(advice.time, timeFormat === '24h' ? 'HH:mm' : 'h:mm a', { locale: dateLocale }) });
          return (
            <span className={`next-up-leave ${advice.kind === 'now' ? 'next-up-leave--now' : ''}`}>
              <Car size={16} strokeWidth={2.2} aria-hidden="true" />
              {text}
              <span className="next-up-leave-drive">{t('nextUp.drive', { minutes: advice.drive })}</span>
            </span>
          );
        })()}
        </span>
      </span>
      <span className="next-up-count" aria-hidden={soon ? undefined : true}>
        {next.now ? (
          <span className="next-up-count-unit">{t('nextUp.until', { time: clock(event.end) })}</span>
        ) : soon ? (
          <>
            <span className="next-up-count-num">{next.minutes}</span>
            <span className="next-up-count-unit">{t('nextUp.min')}</span>
          </>
        ) : (
          <span className="next-up-count-num next-up-count-num--time">{clock(event.start)}</span>
        )}
      </span>
    </>
  );

  // Hex colours get a light tint behind; color-mix() isn't in the frame's WebView.
  const tint = /^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : undefined;
  const style = { '--next-up-color': color, '--next-up-bg': tint } as React.CSSProperties;
  return onEventClick ? (
    <button type="button" className="next-up" style={style} onClick={() => onEventClick(event)}>{body}</button>
  ) : (
    <section className="next-up" style={style}>{body}</section>
  );
}
