import { ArrowRight, Users } from 'lucide-react';
import type { FamilyMember } from '../types/family';
import { useTranslation } from '../i18n';
import { inkOn } from '../components/focus/kid-model';

interface PeopleBarProps {
  members: FamilyMember[];
  selected: string | null;
  onSelect: (memberId: string | null) => void;
  /** Shows "{name}'s page" next to the bar when someone is picked. */
  onOpenPerson?: (memberId: string) => void;
  /** Leave out the Everyone chip (the person page always has someone picked). */
  hideEveryone?: boolean;
}

/**
 * Fork: avatar chips for each family member. Picking one filters the view to
 * that person; the pick carries across Calendar, Chores and the person page.
 */
export function PeopleBar({ members, selected, onSelect, onOpenPerson, hideEveryone = false }: PeopleBarProps) {
  const { t } = useTranslation();
  if (members.length === 0) return null;
  const picked = members.find((m) => m.id === selected);
  return (
    <div className="people-bar" role="group" aria-label={t('people.filter')}>
      {!hideEveryone && (
        <button
          type="button"
          className={`people-chip${selected === null ? ' people-chip--active' : ''}`}
          aria-pressed={selected === null}
          onClick={() => onSelect(null)}
        >
          <span className="people-chip-avatar people-chip-avatar--everyone" aria-hidden="true"><Users size={18} /></span>
          <span className="people-chip-name">{t('people.everyone')}</span>
        </button>
      )}
      {members.map((m) => {
        const active = m.id === selected;
        return (
          <button
            key={m.id}
            type="button"
            className={`people-chip${active ? ' people-chip--active' : ''}`}
            style={{ '--person-color': m.color, '--person-ink': inkOn(m.color || '#3b82f6') } as React.CSSProperties}
            aria-pressed={active}
            onClick={() => onSelect(active && !hideEveryone ? null : m.id)}
          >
            <span className="people-chip-avatar" aria-hidden="true">{m.avatar || m.name.slice(0, 1)}</span>
            <span className="people-chip-name">{m.name}</span>
          </button>
        );
      })}
      {picked && onOpenPerson && (
        <button type="button" className="people-bar-open" onClick={() => onOpenPerson(picked.id)}>
          {t('people.openPage', { name: picked.name })} <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}
