import { useState } from 'react';
import { format, isSameDay, parseISO } from 'date-fns';
import { Users } from 'lucide-react';
import type { ChoreStanding } from '../components/Leaderboard';
import { UnassignedChoreCard } from '../components/UnassignedChoreCard';
import { guestCompletionBy } from '../display/guest-mode';
import type { useChores } from '../hooks/useChores';
import { useTranslation } from '../i18n';
import { ApproveSheet, RewardCard, StarCount } from '../rewards/RewardsBoard';
import { nextReward, rewardsFor, starBalance, type Reward } from '../rewards/model';
import type { useRewards } from '../rewards/useRewards';
import type { CalendarEvent } from '../types';
import { UNCREDITED_MEMBER_ID, type FamilyMember } from '../types/family';
import { ChoreTicks } from './ChoreTicks';
import { PersonPicker } from './PersonPicker';
import { StandingLine } from './StandingLine';
import { nextOwnEvent, ownTitle } from './today-events';
import { useHandoverDrag } from './useHandoverDrag';

interface EveryoneBoardProps {
  members: FamilyMember[];
  events: CalendarEvent[];
  choresApi: ReturnType<typeof useChores>;
  rewardsApi: ReturnType<typeof useRewards>;
  standings: Map<string, ChoreStanding>;
  currencySymbol: string;
  timeFormat: '12h' | '24h';
  presenceIds: string[];
  now: Date;
  guestActive: boolean;
  onOpenPerson: (memberId: string) => void;
  /** Header buttons, right side. */
  actions?: React.ReactNode;
}

/**
 * Fork: the whole family at once. Each person's tile (tap for their page) has
 * what's next in their day, their standing, today's chores and the next reward
 * hanging under it. Drag a chore to someone else to hand it over for today.
 */
export function EveryoneBoard({ members, events, choresApi, rewardsApi, standings, currencySymbol, timeFormat, presenceIds, now, guestActive, onOpenPerson, actions }: EveryoneBoardProps) {
  const { t, dateLocale } = useTranslation();
  const [approving, setApproving] = useState<{ reward: Reward; member: FamilyMember } | null>(null);
  const { drag, start } = useHandoverDrag((id, from, to) => { void choresApi.handOverChore(id, from, to); });
  const timePattern = timeFormat === '24h' ? 'HH:mm' : 'h:mm a';
  const open = choresApi.chores.filter((c) => c.assigned_to.length === 0 && choresApi.isChoreOnChart(c.id, null));

  const column = (member: FamilyMember) => {
    const chores = choresApi.getChoresForMember(member.id);
    const { completed, total } = choresApi.getMemberProgress(member.id);
    const rewards = member.role === 'child' ? rewardsFor(rewardsApi.rewards, member.id) : [];
    const balance = starBalance(rewardsApi.earned[member.id] ?? 0, rewardsApi.redemptions, member.id);
    const next = nextReward(rewards, balance);
    const event = nextOwnEvent(events, member.id, members, now);
    const starts = event && parseISO(event.start);
    return (
      <div className="everyone-col">
        {event && starts && (
          <button type="button" className="everyone-next" onClick={() => onOpenPerson(member.id)}>
            <span className="everyone-next-time">{isSameDay(starts, now) ? format(starts, timePattern, { locale: dateLocale }) : t('person.continues')}</span>
            <span className="everyone-next-title">{ownTitle(event.title, member)}</span>
          </button>
        )}
        <StandingLine standing={standings.get(member.id)} streak={choresApi.getStreakForMember(member.id)} currencySymbol={currencySymbol} />
        {total > 0 && (
          <div className="everyone-progress">
            <div className="person-progress" aria-hidden="true"><span style={{ width: `${(completed / total) * 100}%` }} /></div>
            <span className="person-chores-count">{completed}/{total}</span>
          </div>
        )}
        {chores.length === 0
          ? <p className="person-empty">{t('person.noChores')}</p>
          : (
            <ChoreTicks
              chores={chores}
              memberId={member.id}
              members={members}
              api={choresApi}
              currencySymbol={currencySymbol}
              guestActive={guestActive}
              onDragStart={guestActive || members.length < 2 ? undefined : start}
              draggingId={drag?.from === member.id ? drag.chore.id : undefined}
            />
          )}
        {next && (
          <section className="everyone-reward" aria-label={t('rewards.title')}>
            <header className="everyone-reward-head">
              <span>{t('rewards.title')}</span>
              <StarCount count={balance} />
            </header>
            <RewardCard reward={next} balance={balance} onGet={() => setApproving({ reward: next, member })} />
            {rewards.length > 1 && (
              <button type="button" className="everyone-more" onClick={() => onOpenPerson(member.id)}>
                {t('people.moreRewards', { count: rewards.length - 1 })}
              </button>
            )}
          </section>
        )}
      </div>
    );
  };

  return (
    <div className="person-view">
      <header className="person-head">
        <div className="person-id">
          <span className="person-avatar person-avatar--everyone" aria-hidden="true"><Users size={34} /></span>
          <div>
            <h1 className="person-name">{t('people.everyone')}</h1>
            <p className="person-date">{format(now, 'EEEE d MMMM', { locale: dateLocale })}</p>
          </div>
        </div>
        {actions}
      </header>

      {open.length > 0 && (
        <section className="everyone-open">
          <h2 className="person-card-title">{t('chores.openChores')}</h2>
          <div className="chores-unassigned-list">
            {open.map((chore) => (
              <UnassignedChoreCard
                key={chore.id}
                chore={chore}
                members={members}
                onClaim={(id, memberId) => { void choresApi.handOverChore(id, '', memberId); }}
                onComplete={(id, memberId) => { void choresApi.completeChore(id, memberId, guestCompletionBy(guestActive)); }}
                allowClaim={!guestActive}
                checkedOffByGuest={choresApi.isChoreCheckedByGuest(chore.id, UNCREDITED_MEMBER_ID)}
                currencySymbol={currencySymbol}
                weekStartsOn={choresApi.weekStartsOn}
              />
            ))}
          </div>
        </section>
      )}

      <PersonPicker members={members} selectedId="" onSelect={onOpenPerson} presenceIds={presenceIds} now={now} timeFormat={timeFormat} below={column} dropOn={drag?.over} />

      {drag && (
        <div className="chore-drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {drag.chore.icon || '✨'} {drag.chore.name}
        </div>
      )}

      {approving && (
        <ApproveSheet
          reward={approving.reward}
          member={approving.member}
          onApproved={async () => { await rewardsApi.redeem(approving.reward, approving.member.id); setApproving(null); }}
          onClose={() => setApproving(null)}
        />
      )}
    </div>
  );
}
