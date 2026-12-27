import { format, isSameDay, parseISO, subDays } from 'date-fns';
import { useTranslation } from '../i18n';
import type { FamilyMember } from '../types/family';
import { inkOn } from '../components/focus/kid-model';
import { usePeopleToday, type PersonToday } from '../components/home/PeopleToday';

interface PersonPickerProps {
  members: FamilyMember[];
  selectedId: string;
  /** Left out on the locked Kid Display: tiles are read-only, tracked people only. */
  onSelect?: (memberId: string) => void;
  /** person.* entities picked in Settings → Home page → Comings and goings. */
  presenceIds: string[];
  now: Date;
  timeFormat: '12h' | '24h';
  /** Hung under each tile (the everyone board). */
  below?: (member: FamilyMember) => React.ReactNode;
  /** The column a dragged chore would drop on. */
  dropOn?: string | null;
}

const first = (name: string) => name.trim().split(/\s+/)[0]?.toLowerCase() ?? '';

/**
 * Fork: the People page's person picker. A tile per family member; anyone
 * whose phone is in Home Assistant also shows home/out and today's comings
 * and goings. Names and home/out only, never where.
 */
export function PersonPicker({ members, selectedId, onSelect, presenceIds, now, timeFormat, below, dropOn }: PersonPickerProps) {
  const { t, dateLocale } = useTranslation();
  const people = usePeopleToday(presenceIds);

  const pattern = timeFormat === '24h' ? 'HH:mm' : 'h:mm a';
  const time = (iso: string) => format(parseISO(iso), pattern, { locale: dateLocale });
  const presenceOf = (m: FamilyMember) => people.find((p) => first(p.name) === first(m.name));

  /** Today's flips, or when the current state started if they haven't moved today. */
  const movesLine = (p: PersonToday): string[] => {
    const today = (p.moves ?? []).filter((mv) => isSameDay(parseISO(mv.at), now));
    if (today.length > 0) {
      return today.map((mv) => t(mv.home ? 'people.gotHome' : 'people.left', { time: time(mv.at) }));
    }
    if (!p.changedAt) return [];
    const at = parseISO(p.changedAt);
    if (isSameDay(at, subDays(now, 1))) return [t('people.sinceYesterday', { time: time(p.changedAt) })];
    return [t('people.since', { time: format(at, `EEE ${pattern}`, { locale: dateLocale }) })];
  };

  const shown = onSelect ? members : members.filter((m) => presenceOf(m));
  if (shown.length === 0 || (!below && onSelect && shown.length < 2 && people.length === 0)) return null;

  return (
    <ul className={`person-pick${below ? ' person-pick--board' : ''}`} role={onSelect ? 'group' : undefined} aria-label={t(onSelect ? 'people.filter' : 'people.whereEveryone')}>
      {shown.map((m) => {
        const presence = presenceOf(m);
        const state = !presence ? 'untracked' : presence.home === null ? 'unknown' : presence.home ? 'home' : 'out';
        const active = m.id === selectedId;
        const line = presence && presence.home !== null ? movesLine(presence) : [];
        const body = (
          <>
            <span className="person-pick-avatar" aria-hidden="true">
              {m.avatar || m.name.slice(0, 1)}
              {presence && <span className="person-pick-dot" />}
            </span>
            <span className="person-pick-text">
              <span className="person-pick-name">
                <span className="person-pick-label">{m.name}</span>
                {presence && (
                  <span className="person-pick-state">
                    {presence.home === null ? t('people.unknown') : t(presence.home ? 'people.home' : 'people.out')}
                  </span>
                )}
              </span>
              {line.length > 0 && (
                <span className="person-pick-moves">
                  {line.map((part, i) => <span key={i}>{part}{i < line.length - 1 && ' · '}</span>)}
                </span>
              )}
            </span>
          </>
        );
        const cls = `person-pick-tile person-pick-tile--${state}${active && onSelect ? ' person-pick-tile--active' : ''}`;
        const style = { '--person-color': m.color, '--person-ink': inkOn(m.color || '#3b82f6') } as React.CSSProperties;
        return (
          <li key={m.id} style={below ? style : undefined} data-member={below ? m.id : undefined} className={dropOn === m.id ? 'everyone-drop' : undefined}>
            {onSelect ? (
              <button type="button" className={cls} style={style} aria-pressed={active} onClick={() => onSelect(m.id)}>
                {body}
              </button>
            ) : (
              <div className={cls} style={style}>{body}</div>
            )}
            {below?.(m)}
          </li>
        );
      })}
    </ul>
  );
}
