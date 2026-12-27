import { useEffect } from 'react';
import { Pencil, Users } from 'lucide-react';
import { ChoresPeriodToggle, useChoreStandings } from '../components/Leaderboard';
import { useChores } from '../hooks/useChores';
import { useTickingNow } from '../hooks/useLocalCalendarDay';
import { useTranslation } from '../i18n';
import { useRewards } from '../rewards/useRewards';
import type { CalendarEvent } from '../types';
import { STAR_CURRENCY, type FamilyMember } from '../types/family';
import { EveryoneBoard } from './EveryoneBoard';
import { ManageChores } from './ManageChores';
import { PersonView } from './PersonView';

interface PeopleViewProps {
  members: FamilyMember[];
  /** Whose page, or null for everyone. */
  person: string | null;
  onPerson: (memberId: string | null) => void;
  managing: boolean;
  onManaging: (managing: boolean) => void;
  events: CalendarEvent[];
  timeFormat: '12h' | '24h';
  currencySymbol: string;
  presenceIds: string[];
  guestActive?: boolean;
}

/**
 * Fork: People and Chores in one screen. Everyone's chores and standings side
 * by side, one person's page, and one place to add or change chores and rewards.
 */
export function PeopleView({ members, person, onPerson, managing, onManaging, events, timeFormat, currencySymbol, presenceIds, guestActive = false }: PeopleViewProps) {
  const { t } = useTranslation();
  const now = useTickingNow(60_000);
  const choresApi = useChores();
  const rewardsApi = useRewards(currencySymbol === STAR_CURRENCY, choresApi);
  const { period, setPeriod, standings } = useChoreStandings(choresApi);
  const member = members.find((m) => m.id === person);

  // A person's page can redeem or tick with its own copy of the data.
  const { refresh } = choresApi;
  const { refresh: refreshRewards } = rewardsApi;
  useEffect(() => { void refresh(); void refreshRewards(); }, [refresh, refreshRewards, person, managing]);

  if (managing && !guestActive) {
    return (
      <ManageChores
        members={members}
        person={member?.id ?? null}
        choresApi={choresApi}
        rewardsApi={rewardsApi}
        currencySymbol={currencySymbol}
        onDone={() => onManaging(false)}
      />
    );
  }

  const actions = (
    <div className="person-actions">
      {member ? (
        <button type="button" className="btn btn--secondary person-action" onClick={() => onPerson(null)}>
          <Users size={18} /> {t('people.everyone')}
        </button>
      ) : (
        <ChoresPeriodToggle period={period} onChange={setPeriod} />
      )}
      {!guestActive && (
        <button type="button" className="btn btn--secondary person-action" onClick={() => onManaging(true)}>
          <Pencil size={16} /> {t('people.manage')}
        </button>
      )}
    </div>
  );

  if (member) {
    return (
      <PersonView
        memberId={member.id}
        members={members}
        events={events}
        timeFormat={timeFormat}
        currencySymbol={currencySymbol}
        guestActive={guestActive}
        presenceIds={presenceIds}
        onSelect={(id) => onPerson(id === member.id ? null : id)}
        actions={actions}
      />
    );
  }

  return (
    <EveryoneBoard
      members={members}
      events={events}
      choresApi={choresApi}
      rewardsApi={rewardsApi}
      standings={standings}
      currencySymbol={currencySymbol}
      timeFormat={timeFormat}
      presenceIds={presenceIds}
      now={now}
      guestActive={guestActive}
      onOpenPerson={onPerson}
      actions={actions}
    />
  );
}
