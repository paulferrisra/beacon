import { useState, useMemo, useEffect, useSyncExternalStore } from 'react';
import { StreakBadge } from './StreakBadge';
import { useChores } from '../hooks/useChores';
import { useFamily } from '../hooks/useFamily';
import { useSettings } from '../hooks/useSettings';
import { MemberEarnings, formatChoreValue } from '../types/family';
import { localDayKey } from '../api/date-keys';
import { getChoreWeekStart, subscribeChoreWeekStart } from '../api/chore-week-start';
import { useTranslation } from '../i18n';
import { choreWeekRange, compareEarnings, rankMembers } from './chore-ranks';

interface LeaderboardProps {
  open: boolean;
  onClose: () => void;
}

type Period = 'week' | 'month';

function getMonthRange(): [string, string] {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return [localDayKey(start), localDayKey(end)];
}

const RANK_DECORATIONS = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];

export function Leaderboard({ open, onClose }: LeaderboardProps) {
  const { t } = useTranslation();
  const { members } = useFamily();
  const { settings } = useSettings();
  const { getEarningsForPeriod, getStreakForMember } = useChores();
  const [period, setPeriod] = useState<Period>('week');
  const [earnings, setEarnings] = useState<MemberEarnings[]>([]);

  const weekStartsOn = useSyncExternalStore(subscribeChoreWeekStart, getChoreWeekStart, getChoreWeekStart);
  const [start, end] = period === 'week' ? choreWeekRange(new Date(), weekStartsOn) : getMonthRange();

  useEffect(() => {
    getEarningsForPeriod(start, end).then(setEarnings);
  }, [start, end, getEarningsForPeriod]);

  // Build ranked list — include members with zero earnings too
  const ranked = useMemo(() => {
    const earningsMap = new Map(earnings.map((e) => [e.member_id, e]));
    const list = members
      .map((m) => ({
        member: m,
        earnings: earningsMap.get(m.id) ?? { member_id: m.id, total_cents: 0, chore_count: 0 },
        streak: getStreakForMember(m.id),
      }))
      .sort((a, b) => compareEarnings(a.earnings, b.earnings));
    const ranks = rankMembers(list.map((entry) => entry.earnings));
    return list.map((entry) => ({ ...entry, rank: ranks.get(entry.member.id) ?? list.length }));
  }, [members, earnings, getStreakForMember]);

  return (
    <div className={`slide-panel slide-panel--right ${open ? 'slide-panel--open' : ''}`}>
      <div className="slide-panel-header">
        <h2 className="slide-panel-title">{t('leaderboard.title')}</h2>
        <button type="button" className="modal-close" onClick={onClose}>
          {'\u00D7'}
        </button>
      </div>

      {/* Period toggle */}
      <div className="lb-period-toggle">
        <button
          type="button"
          className={`lb-period-btn ${period === 'week' ? 'lb-period-btn--active' : ''}`}
          onClick={() => setPeriod('week')}
        >
          {t('leaderboard.thisWeek')}
        </button>
        <button
          type="button"
          className={`lb-period-btn ${period === 'month' ? 'lb-period-btn--active' : ''}`}
          onClick={() => setPeriod('month')}
        >
          {t('leaderboard.thisMonth')}
        </button>
      </div>

      <div className="slide-panel-body">
        {ranked.length === 0 && (
          <div className="chores-empty">{t('leaderboard.empty')}</div>
        )}

        <div className="lb-list">
          {ranked.map((entry, index) => (
            <div
              key={entry.member.id}
              className={`lb-row ${entry.rank <= 3 ? 'lb-row--top' : ''}`}
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <span className="lb-rank">
                {entry.rank <= 3 ? RANK_DECORATIONS[entry.rank - 1] : `#${entry.rank}`}
              </span>
              <span
                className="lb-avatar"
                style={{ backgroundColor: entry.member.color + '22', borderColor: entry.member.color }}
              >
                {entry.member.avatar}
              </span>
              <div className="lb-info">
                <span className="lb-name">{entry.member.name}</span>
                <span className="lb-stats">
                  {entry.earnings.chore_count === 1 
                    ? t('leaderboard.choreCompletedSingular', { count: entry.earnings.chore_count })
                    : t('leaderboard.choresCompleted', { count: entry.earnings.chore_count })
                  }
                </span>
              </div>
              <StreakBadge streak={entry.streak} size="sm" />
              <span className="lb-earnings">{formatChoreValue(entry.earnings.total_cents, settings.currencySymbol)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Fork: the leaderboard lives in the People columns instead of its own strip,
 * so each name shows once. This gives each person's rank and chores done this
 * week or month; ChoresPeriodToggle switches between them.
 */
export interface ChoreStanding {
  rank: number;
  choreCount: number;
  totalCents: number;
}

export function useChoreStandings({ getEarningsForPeriod, completions }: Pick<ReturnType<typeof useChores>, 'getEarningsForPeriod' | 'completions'>) {
  const { members } = useFamily();
  const [period, setPeriod] = useState<Period>('week');
  const [earnings, setEarnings] = useState<MemberEarnings[]>([]);
  const weekStartsOn = useSyncExternalStore(subscribeChoreWeekStart, getChoreWeekStart, getChoreWeekStart);
  const [start, end] = period === 'week' ? choreWeekRange(new Date(), weekStartsOn) : getMonthRange();

  useEffect(() => {
    getEarningsForPeriod(start, end).then(setEarnings);
  }, [start, end, getEarningsForPeriod, completions]);

  const standings = useMemo(() => {
    const earningsMap = new Map(earnings.map((e) => [e.member_id, e]));
    const totals = members
      .map((m) => earningsMap.get(m.id) ?? { member_id: m.id, total_cents: 0, chore_count: 0 });
    const ranks = rankMembers(totals);
    return new Map<string, ChoreStanding>(
      totals.map((e) => [e.member_id, { rank: ranks.get(e.member_id) ?? totals.length, choreCount: e.chore_count, totalCents: e.total_cents }]),
    );
  }, [members, earnings]);

  return { period, setPeriod, standings };
}

export function rankDecoration(standing: ChoreStanding | undefined): string {
  if (!standing || standing.choreCount === 0 || standing.rank > 3) return '';
  return RANK_DECORATIONS[standing.rank - 1];
}

export function ChoresPeriodToggle({ period, onChange }: { period: Period; onChange: (period: Period) => void }) {
  const { t } = useTranslation();
  return (
    <div className="lb-period-toggle chores-lb-toggle" role="group" aria-label={t('leaderboard.title')}>
      <button
        type="button"
        className={`lb-period-btn ${period === 'week' ? 'lb-period-btn--active' : ''}`}
        aria-pressed={period === 'week'}
        onClick={() => onChange('week')}
      >
        {t('leaderboard.thisWeek')}
      </button>
      <button
        type="button"
        className={`lb-period-btn ${period === 'month' ? 'lb-period-btn--active' : ''}`}
        aria-pressed={period === 'month'}
        onClick={() => onChange('month')}
      >
        {t('leaderboard.thisMonth')}
      </button>
    </div>
  );
}
