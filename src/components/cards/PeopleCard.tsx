import type { DashboardCardProps } from '../../types/dashboard-cards';
import type { FamilyMember } from '../../types/family';
import { useTranslation } from '../../i18n';
import { orderPeople, personStatus, usePeopleToday, type PersonToday } from '../home/PeopleToday';

/** The family member with the same first name, for their colour. */
function memberColor(person: PersonToday, members: FamilyMember[]): string | undefined {
  const first = (name: string) => name.trim().split(/\s+/)[0]?.toLowerCase();
  return members.find((m) => first(m.name) === first(person.name))?.color;
}

/**
 * Fork: who's home, from each person's Home Assistant phone app (Settings →
 * Home page → Comings and goings). Two to a row: a coloured initial with a
 * home/out dot, the name, and "Got home 15:10" or "Left 08:05".
 */
export function PeopleCard({ context }: DashboardCardProps) {
  const { t, lang } = useTranslation();
  const people = usePeopleToday(context.homeControl?.people ?? []);
  if (people.length === 0) return null;
  const locale = lang === 'en' ? 'en-GB' : lang;

  return (
    <section className="dash-sidebar-section people-card" aria-label={t('people.whosHome')}>
      <h3 className="dash-sidebar-heading">{t('people.whosHome')}</h3>
      <ul className="people-card-list">
        {orderPeople(people, context.now).map((person) => {
          const color = memberColor(person, context.members) ?? 'var(--accent)';
          const state = person.home === null ? 'unknown' : person.home ? 'home' : 'out';
          return (
            <li key={person.id} className={`people-card-person people-card-person--${state}`}>
              <span className="people-card-avatar" style={{ '--person-color': color } as React.CSSProperties} aria-hidden="true">
                {person.name.slice(0, 1)}
                <span className="people-card-dot" />
              </span>
              <span className="people-card-text">
                <span className="people-card-name">{person.name}</span>
                <span className="people-card-status">{personStatus(person, context.now, locale, t)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
