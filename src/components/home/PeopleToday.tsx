/**
 * Fork: who got home or left today, from each person's Home Assistant phone
 * app. Shown on the front door card. The server sends names and home/out
 * only – never where anyone is.
 */
import { useEffect, useState } from 'react';
import { getBeaconAction } from '../../api/ha-rest';
import { useTranslation, type I18nValue } from '../../i18n';

export interface PersonToday {
  id: string;
  name: string;
  home: boolean | null;
  changedAt: string | null;
  /** The last few home/out flips in the past day, oldest first. */
  moves?: { home: boolean; at: string }[];
}

const POLL_MS = 60_000;

function sameLocalDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

/** Today's movers first, newest first; then everyone else by name. */
export function orderPeople(people: PersonToday[], now: Date): PersonToday[] {
  const today = (p: PersonToday) => (p.changedAt && sameLocalDay(p.changedAt, now) ? Date.parse(p.changedAt) : 0);
  return [...people].sort((a, b) => today(b) - today(a) || a.name.localeCompare(b.name, 'sv'));
}

/** Polls the people-today action for the given person entities. */
export function usePeopleToday(ids: string[]): PersonToday[] {
  const [people, setPeople] = useState<PersonToday[]>([]);
  const key = ids.join(',');

  useEffect(() => {
    if (!key) { setPeople([]); return; }
    let cancelled = false;
    const load = () => {
      getBeaconAction('/beacon-action/people-today')
        .then((data) => {
          const list = (data as { people?: PersonToday[] } | null)?.people;
          if (!cancelled && Array.isArray(list)) setPeople(list);
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [key]);

  return people;
}

/** "Got home 15:10", "Left 08:05", or Home/Out when they haven't moved today. */
export function personStatus(
  person: PersonToday,
  now: Date,
  locale: string,
  t: I18nValue['t'],
): string {
  if (person.home === null) return t('people.unknown');
  const moved = person.changedAt && sameLocalDay(person.changedAt, now) ? person.changedAt : null;
  if (!moved) return t(person.home ? 'people.home' : 'people.out');
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(moved));
  return t(person.home ? 'people.gotHome' : 'people.left', { time });
}

export function PeopleToday({ ids, locale }: { ids: string[]; locale: string }) {
  const { t } = useTranslation();
  const people = usePeopleToday(ids);
  if (people.length === 0) return null;
  const now = new Date();

  return (
    <ul className="home-people" aria-label={t('people.title')}>
      {orderPeople(people, now).map((person) => (
        <li key={person.id} className={`home-person ${person.home ? 'home-person--home' : ''}`}>
          <span className="home-person-avatar" aria-hidden="true">{person.name.slice(0, 1)}</span>
          <span className="home-person-name">{person.name}</span>
          <span className="home-person-status">{personStatus(person, now, locale, t)}</span>
        </li>
      ))}
    </ul>
  );
}
