import { format, parseISO } from 'date-fns';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import type { FamilyMember } from '../../types/family';
import { useTranslation } from '../../i18n';
import { usePeopleToday, type PersonToday } from '../home/PeopleToday';
import { eventPeople } from '../../person/model';

const R = 27;
const C = 2 * Math.PI * R;

function presenceFor(member: FamilyMember, people: PersonToday[]): boolean | null {
  const first = (name: string) => name.trim().split(/\s+/)[0]?.toLowerCase();
  return people.find((p) => first(p.name) === first(member.name))?.home ?? null;
}

/**
 * Fork: the family at a glance. A tile per person – avatar with a ring for
 * today's chores, home or out, and what's next for them today. Tap a tile
 * for that person's page.
 */
export function FamilyCard({ context }: DashboardCardProps) {
  const { t, dateLocale } = useTranslation();
  const people = usePeopleToday(context.homeControl?.people ?? []);
  const { members, now } = context;
  if (members.length === 0) return null;
  const timePattern = context.timeFormat === '24h' ? 'HH:mm' : 'h:mm a';

  return (
    <section className="dash-sidebar-section family-card" aria-label={t('people.family')}>
      <h3 className="dash-sidebar-heading">{t('people.family')}</h3>
      <div className="family-card-grid">
        {members.map((m) => {
          const chores = context.filteredChores.filter((c) => c.assigned_to.includes(m.id));
          const progress = chores.length > 0 ? context.choreProgress?.(m.id) : undefined;
          const total = progress?.total ?? chores.length;
          const done = progress?.completed ?? chores.filter((c) => context.completedChoreIds.has(c.id)).length;
          const fraction = total > 0 ? done / total : 0;
          const next = context.todayEvents
            .filter((e) => !e.allDay && parseISO(e.end) > now)
            .filter((e) => { const p = eventPeople(e, members); return p !== 'everyone' && p.includes(m.id); })
            .sort((a, b) => a.start.localeCompare(b.start))[0];
          const home = presenceFor(m, people);
          return (
            <button
              key={m.id}
              type="button"
              className="family-tile"
              style={{ '--person-color': m.color } as React.CSSProperties}
              onClick={() => context.onOpenPerson?.(m.id)}
              aria-label={t('people.openPage', { name: m.name })}
            >
              <span className="family-tile-avatar">
                <svg viewBox="0 0 60 60" aria-hidden="true">
                  <circle className="family-tile-track" cx="30" cy="30" r={R} />
                  {done > 0 && (
                    <circle className="family-tile-ring" cx="30" cy="30" r={R} strokeDasharray={`${C * fraction} ${C}`} transform="rotate(-90 30 30)" />
                  )}
                </svg>
                <span className="family-tile-face" aria-hidden="true">{m.avatar || m.name.slice(0, 1)}</span>
                {home !== null && <span className={`family-tile-dot family-tile-dot--${home ? 'home' : 'out'}`} title={home ? t('people.home') : t('people.out')} />}
              </span>
              <span className="family-tile-text">
                <span className="family-tile-name">{m.name}</span>
                <span className="family-tile-line">
                  {next
                    ? `${format(parseISO(next.start), timePattern, { locale: dateLocale })} ${next.title.replace(new RegExp(`^${m.name.split(/\s+/)[0]}\\s*[–—:-]\\s*`, 'i'), '')}`
                    : total > 0
                      ? t('person.choresDone', { done, total })
                      : t('person.freeToday')}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
