/**
 * Fork: one line on the dashboard when a child's event in the next week has
 * nobody taking them or bringing them home, or the driver is busy. Tap it to
 * sort them out.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { addDays, format, isSameDay, parseISO } from 'date-fns';
import { Car, ChevronRight, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';
import { LEGS, clashFor, dayKey, missingLegs, rideKids, ridesFor, usualKey, type RideLegs, type Rides } from '../../lib/rides.cjs';
import { ownTitle } from '../person/today-events';
import { RidePicker, rideText } from './RidePicker';
import { saveRides, useRides } from './useRides';

export const RIDE_DAYS = 7;

export interface RideRow {
  event: CalendarEvent;
  missing: number;
  clashes: Array<{ driver: string; with: CalendarEvent }>;
}

/** The week's lifts, soonest first. */
export function rideRows(events: CalendarEvent[], rides: Rides, members: FamilyMember[], now: Date): RideRow[] {
  const end = addDays(now, RIDE_DAYS).getTime();
  return events
    .filter((e) => rideKids(e, members).length > 0 && Date.parse(e.end) > now.getTime() && Date.parse(e.start) < end)
    .map((event) => {
      const legs = ridesFor(event, rides, members);
      // The way there is history once it has started.
      const open = LEGS.filter((leg) => leg === 'home' || Date.parse(event.start) > now.getTime());
      return {
        event,
        missing: missingLegs(event, rides, members).filter((leg) => open.includes(leg)).length,
        clashes: open.flatMap((leg) => {
          const other = clashFor(event, leg, rides, members, events);
          return other ? [{ driver: legs[leg]!, with: other }] : [];
        }).filter((c, i, all) => all.findIndex((d) => d.driver === c.driver && d.with === c.with) === i),
      };
    })
    .sort((a, b) => Date.parse(a.event.start) - Date.parse(b.event.start));
}

export function RidesBanner({ events, members, timeFormat }: { events: CalendarEvent[]; members: FamilyMember[]; timeFormat: string }) {
  const { t, dateLocale } = useTranslation();
  const rides = useRides();
  const [open, setOpen] = useState(false);
  const now = new Date();
  const minute = Math.floor(now.getTime() / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => rideRows(events, rides, members, new Date()), [events, rides, members, minute]);
  const wrong = rows.filter((r) => r.missing > 0 || r.clashes.length > 0);
  if (wrong.length === 0 && !open) return null;

  const pattern = timeFormat === '24h' ? 'HH:mm' : 'h:mm a';
  const clock = (iso: string) => format(parseISO(iso), pattern, { locale: dateLocale });
  const day = (iso: string) => {
    const d = parseISO(iso);
    if (isSameDay(d, now)) return t('person.today');
    if (isSameDay(d, addDays(now, 1))) return t('person.tomorrow');
    return format(d, 'EEEE', { locale: dateLocale });
  };

  return (
    <>
      {wrong.length > 0 && (
        <div className="email-imports email-imports--problem">
          <button type="button" className="email-imports-open" onClick={() => setOpen(true)}>
            <Car size={18} className="email-import-icon" aria-hidden="true" />
            <span className="email-imports-title">{t('rides.toSort', { count: wrong.length })}</span>
            <span className="email-imports-summary">{wrong.map((r) => `${r.event.title}, ${day(r.event.start)}`).join(' · ')}</span>
            <ChevronRight size={18} className="email-import-icon" aria-hidden="true" />
          </button>
        </div>
      )}
      {open && createPortal(
        <div className="recipe-dialog-backdrop" onClick={() => setOpen(false)}>
          <div className="recipe-dialog rides-dialog" role="dialog" aria-modal="true" aria-label={t('rides.title')} onClick={(e) => e.stopPropagation()}>
            <header className="recipe-dialog-head">
              <h2>{t('rides.title')}</h2>
              <button type="button" className="cook-icon-btn" onClick={() => setOpen(false)} aria-label={t('common.close')}><X size={20} /></button>
            </header>
            <ul className="ride-rows">
              {rows.map((row) => (
                <li key={dayKey(row.event)} className={`ride-row${row.missing > 0 || row.clashes.length > 0 ? ' ride-row--open' : ''}`}>
                  <div className="ride-row-what">
                    <span className="ride-row-title">{row.event.title}</span>
                    <span className="ride-row-when">{`${day(row.event.start)} ${clock(row.event.start)}–${clock(row.event.end)}`}</span>
                    {row.clashes.map((c) => {
                      const driver = members.find((m) => `m:${m.id}` === c.driver);
                      return (
                      <span key={`${c.driver}-${dayKey(c.with)}`} className="ride-row-clash">
                        {t('rides.clash', { name: rideText(c.driver, members, t), event: driver ? ownTitle(c.with.title, driver) : c.with.title, time: clock(c.with.start) })}
                      </span>
                      );
                    })}
                  </div>
                  <RideAnswer event={row.event} rides={rides} members={members} />
                </li>
              ))}
            </ul>
            <footer className="recipe-dialog-foot">
              <button type="button" className="recipes-add" onClick={() => setOpen(false)}>{t('common.done')}</button>
            </footer>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function RideAnswer({ event, rides, members }: { event: CalendarEvent; rides: Rides; members: FamilyMember[] }) {
  const { t, dateLocale } = useTranslation();
  const legs = ridesFor(event, rides, members);
  const usual = !rides.days[dayKey(event)] && !!rides.usual[usualKey(event)];
  const [every, setEvery] = useState(usual);
  const save = (next: RideLegs, weekly: boolean) => { void saveRides(event, next, weekly); };
  return (
    <div className="ride-answer">
      <RidePicker legs={legs} members={members} onChange={(next) => save(next, every)} />
      <label className="ride-every">
        <input type="checkbox" checked={every} onChange={(e) => { setEvery(e.target.checked); save(legs, e.target.checked); }} />
        {t('rides.every', { day: format(parseISO(event.start), 'EEEE', { locale: dateLocale }) })}
      </label>
    </div>
  );
}
