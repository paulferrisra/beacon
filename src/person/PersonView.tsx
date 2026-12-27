import { useEffect, useMemo } from 'react';
import { addDays, format, isSameDay, parseISO, startOfDay } from 'date-fns';
import { Check, MapPin } from 'lucide-react';
import { useChores } from '../hooks/useChores';
import { useTickingNow } from '../hooks/useLocalCalendarDay';
import { useTranslation } from '../i18n';
import { RewardStrip } from '../rewards/RewardsBoard';
import type { CalendarEvent } from '../types';
import { formatChoreValue, type FamilyMember } from '../types/family';
import { inkOn, occursOn } from '../components/focus/kid-model';
import { eventPeople, mentions } from './model';
import { PersonPicker } from './PersonPicker';

interface PersonViewProps {
  memberId: string;
  members: FamilyMember[];
  events: CalendarEvent[];
  timeFormat: '12h' | '24h';
  currencySymbol: string;
  guestActive?: boolean;
  /** person.* entities whose home/out shows on the picker tiles. */
  presenceIds?: string[];
  /** Switch person. Left out on the locked Kid Display. */
  onSelect?: (memberId: string) => void;
  /** Bumped when voice or text finishes a chore, so the list reloads. */
  choresTick?: number;
}

const COMING_UP_DAYS = 6;
const COMING_UP_MAX = 10;

/** "Milo – Sam's party" reads as "Sam's party" on Milo's own page. */
function ownTitle(title: string, member: FamilyMember): string {
  const first = member.name.trim().split(/\s+/)[0] ?? '';
  for (const name of [member.name.trim(), first]) {
    const m = title.match(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[–—:-]\\s*`, 'iu'));
    if (m && mentions(title, name)) return title.slice(m[0].length) || title;
  }
  return title;
}

function sortEvents(list: CalendarEvent[]): CalendarEvent[] {
  return [...list].sort((a, b) => (Number(b.allDay) - Number(a.allDay)) || a.start.localeCompare(b.start));
}

/**
 * Fork: one person's page – today's schedule and the week ahead next to their
 * chores and rewards. Opened from the People menu, the dashboard's family
 * card or the people bar; also the locked Kid Display.
 */
export function PersonView({ memberId, members, events, timeFormat, currencySymbol, guestActive = false, presenceIds = [], onSelect, choresTick = 0 }: PersonViewProps) {
  const { t, dateLocale } = useTranslation();
  const now = useTickingNow(60_000);
  const choresApi = useChores();
  const member = members.find((m) => m.id === memberId);

  const { refresh } = choresApi;
  useEffect(() => { void refresh(); }, [refresh, memberId, choresTick]);

  const mine = useMemo(() => events.filter((e) => {
    const people = eventPeople(e, members);
    return people === 'everyone' || people.includes(memberId);
  }), [events, members, memberId]);

  if (!member) return null;

  const today = sortEvents(mine.filter((e) => occursOn(e, now)));
  const comingUp: { day: Date; events: CalendarEvent[] }[] = [];
  let shown = 0;
  for (let i = 1; i <= COMING_UP_DAYS && shown < COMING_UP_MAX; i += 1) {
    const day = addDays(startOfDay(now), i);
    // An event that ends at midnight belongs to the day before.
    const list = sortEvents(mine.filter((e) => occursOn(e, day) && (e.allDay || parseISO(e.end).getTime() - day.getTime() > 60_000)))
      .slice(0, COMING_UP_MAX - shown);
    if (list.length > 0) { comingUp.push({ day, events: list }); shown += list.length; }
  }

  const chores = choresApi.getChoresForMember(memberId);
  const doneIds = new Set(chores.filter((c) => choresApi.isChoreCompletedToday(c.id, memberId)).map((c) => c.id));
  const doneCount = doneIds.size;
  const timePattern = timeFormat === '24h' ? 'HH:mm' : 'h:mm a';

  const when = (e: CalendarEvent, day: Date) => {
    if (e.allDay) return t('person.allDay');
    const start = parseISO(e.start);
    if (!isSameDay(start, day)) return t('person.continues');
    return `${format(start, timePattern, { locale: dateLocale })}–${format(parseISO(e.end), timePattern, { locale: dateLocale })}`;
  };

  const row = (e: CalendarEvent, day: Date) => {
    const everyone = eventPeople(e, members) === 'everyone';
    return (
      <li key={`${e.id}-${day.toDateString()}`} className={`person-event${everyone ? ' person-event--everyone' : ''}`}>
        <span className="person-event-time">{when(e, day)}</span>
        <span className="person-event-bar" style={{ background: everyone ? 'var(--text-muted)' : member.color }} aria-hidden="true" />
        <span className="person-event-main">
          <span className="person-event-title">{ownTitle(e.title, member)}</span>
          {(e.location || everyone) && (
            <span className="person-event-meta">
              {everyone && <span className="person-event-tag">{t('people.everyone')}</span>}
              {e.location && <span className="person-event-place"><MapPin size={13} aria-hidden="true" /> {e.location}</span>}
            </span>
          )}
        </span>
      </li>
    );
  };

  const toggle = (choreId: string) => {
    if (doneIds.has(choreId)) void choresApi.uncompleteChore(choreId, memberId);
    else void choresApi.completeChore(choreId, memberId, guestActive ? 'guest' : undefined);
  };

  return (
    <div className="person-view" style={{ '--person-color': member.color, '--person-ink': inkOn(member.color || '#3b82f6') } as React.CSSProperties}>
      <header className="person-head">
        <div className="person-id">
          <span className="person-avatar" aria-hidden="true">{member.avatar || member.name.slice(0, 1)}</span>
          <div>
            <h1 className="person-name">{member.name}</h1>
            <p className="person-date">{format(now, 'EEEE d MMMM', { locale: dateLocale })}</p>
          </div>
        </div>
      </header>

      <PersonPicker members={members} selectedId={memberId} onSelect={onSelect} presenceIds={presenceIds} now={now} timeFormat={timeFormat} />

      <div className="person-grid">
        <section className="person-card person-schedule" aria-label={t('person.today')}>
          <h2 className="person-card-title">{t('person.today')}</h2>
          {today.length === 0 ? (
            <p className="person-empty">{t('person.nothingToday')}</p>
          ) : (
            <ul className="person-events">{today.map((e) => row(e, now))}</ul>
          )}
          {comingUp.length > 0 && (
            <>
              <h2 className="person-card-title person-card-title--next">{t('person.comingUp')}</h2>
              {comingUp.map(({ day, events: list }) => (
                <div key={day.toDateString()} className="person-day">
                  <h3 className="person-day-label">
                    {i18nDay(day, now, t, dateLocale)}
                  </h3>
                  <ul className="person-events person-events--compact">{list.map((e) => row(e, day))}</ul>
                </div>
              ))}
            </>
          )}
        </section>

        <section className="person-card person-chores" aria-label={t('chores.title')}>
          <header className="person-chores-head">
            <h2 className="person-card-title">{t('chores.title')}</h2>
            {chores.length > 0 && (
              <span className="person-chores-count">{t('person.choresDone', { done: doneCount, total: chores.length })}</span>
            )}
          </header>
          {chores.length > 0 && (
            <div className="person-progress" aria-hidden="true">
              <span style={{ width: `${(doneCount / chores.length) * 100}%` }} />
            </div>
          )}
          {chores.length === 0 ? (
            <p className="person-empty">{t('person.noChores')}</p>
          ) : (
            <ul className="person-chore-list">
              {chores.map((c) => {
                const done = doneIds.has(c.id);
                const value = formatChoreValue(c.value_cents, currencySymbol);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={`person-chore${done ? ' person-chore--done' : ''}`}
                      aria-pressed={done}
                      onClick={() => toggle(c.id)}
                    >
                      <span className="person-chore-icon" aria-hidden="true">{c.icon || '✨'}</span>
                      <span className="person-chore-name">{c.name}</span>
                      {value && <span className="person-chore-value">{value}</span>}
                      <span className="person-chore-check" aria-hidden="true">{done && <Check size={22} strokeWidth={3} />}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <RewardStrip member={member} />
        </section>
      </div>
    </div>
  );
}

function i18nDay(day: Date, now: Date, t: ReturnType<typeof useTranslation>['t'], locale: ReturnType<typeof useTranslation>['dateLocale']): string {
  if (isSameDay(day, addDays(startOfDay(now), 1))) return t('person.tomorrow');
  return format(day, 'EEEE d MMMM', { locale });
}
