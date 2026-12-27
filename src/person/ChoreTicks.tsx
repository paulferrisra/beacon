import { Check } from 'lucide-react';
import { formatChoreValue, type Chore, type FamilyMember } from '../types/family';
import type { useChores } from '../hooks/useChores';
import { useTranslation } from '../i18n';

interface ChoreTicksProps {
  chores: Chore[];
  memberId: string;
  members: FamilyMember[];
  api: ReturnType<typeof useChores>;
  currencySymbol: string;
  guestActive?: boolean;
  /** Starts dragging an unfinished chore to someone else. */
  onDragStart?: (chore: Chore, from: string) => (e: React.PointerEvent) => void;
  /** The chore being dragged from this list. */
  draggingId?: string;
}

/** Fork: one person's chores for today as big tap-to-tick rows. */
export function ChoreTicks({ chores, memberId, members, api, currencySymbol, guestActive = false, onDragStart, draggingId }: ChoreTicksProps) {
  const { t } = useTranslation();
  return (
    <ul className="person-chore-list">
      {chores.map((c) => {
        const done = api.isChoreCompletedToday(c.id, memberId);
        const value = formatChoreValue(c.value_cents, currencySymbol);
        const from = api.handedFrom(c.id, memberId);
        const owner = from ? members.find((m) => m.id === from)?.name : undefined;
        const drag = done ? undefined : onDragStart?.(c, memberId);
        return (
          <li key={c.id}>
            <button
              type="button"
              className={`person-chore${done ? ' person-chore--done' : ''}${drag ? ' person-chore--draggable' : ''}${draggingId === c.id ? ' person-chore--dragging' : ''}`}
              onPointerDown={drag}
              aria-pressed={done}
              onClick={() => {
                if (done) void api.uncompleteChore(c.id, memberId);
                else void api.completeChore(c.id, memberId, guestActive ? 'guest' : undefined);
              }}
            >
              <span className="person-chore-icon" aria-hidden="true">{c.icon || '✨'}</span>
              <span className="person-chore-name">
                {c.name}
                {owner && <span className="person-chore-from">{t('people.fromPerson', { name: owner })}</span>}
                {done && api.isChoreCheckedByGuest(c.id, memberId) && (
                  <span className="guest-checked-label">{t('chores.checkedOffByGuest')}</span>
                )}
              </span>
              {value && <span className="person-chore-value">{value}</span>}
              <span className="person-chore-check" aria-hidden="true">{done && <Check size={22} strokeWidth={3} />}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
