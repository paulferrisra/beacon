import { rankDecoration, type ChoreStanding } from '../components/Leaderboard';
import { StreakBadge } from '../components/StreakBadge';
import { useTranslation } from '../i18n';
import { formatChoreValue, type Streak } from '../types/family';

/** Fork: someone's place on the leaderboard: medal, chores done, stars earned and streak. */
export function StandingLine({ standing, streak, currencySymbol }: {
  standing: ChoreStanding | undefined;
  streak: Streak;
  currencySymbol: string;
}) {
  const { t } = useTranslation();
  const count = standing?.choreCount ?? 0;
  const value = formatChoreValue(standing?.totalCents ?? 0, currencySymbol);
  const medal = rankDecoration(standing);
  return (
    <div className="standing-line">
      {medal && <span className="standing-medal" aria-label={`#${standing?.rank}`}>{medal}</span>}
      <span className="standing-text">
        {t(count === 1 ? 'leaderboard.choreCompletedSingular' : 'leaderboard.choresCompleted', { count })}
        {value && ` · ${value}`}
      </span>
      <StreakBadge streak={streak} size="sm" />
    </div>
  );
}
