/**
 * Fork: what PumpSteer is doing right now – storing heat while power is
 * cheap, easing off while it's dear – and how far the house is from target.
 */
import { Flame, Leaf, Snowflake, Sun, TriangleAlert, Plane, Equal } from 'lucide-react';
import { useTranslation } from '../../i18n';
import type { HeatingStatus } from '../../home-control/door';

export function HeatingStatusLine({ status, formatTime }: {
  status: HeatingStatus;
  formatTime: (ms: number) => string;
}) {
  const { t, lang } = useTranslation();
  const fmt = (n: number) => Math.abs(n).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const until = status.expensiveAt ? formatTime(status.expensiveAt) : null;
  const label = {
    storing: until ? t('heat.storingUntil', { time: until }) : t('heat.storing'),
    easingSoon: until ? t('heat.easingSoonAt', { time: until }) : t('heat.easingSoon'),
    easing: t('heat.easing'),
    warmAhead: t('heat.warmAhead'),
    steady: t('heat.steady'),
    holiday: t('heat.holiday'),
    summer: t('heat.summer'),
    problem: t('heat.problem'),
  }[status.kind];
  const Icon = {
    storing: Flame, easingSoon: Leaf, easing: Leaf, warmAhead: Sun, steady: Equal, holiday: Plane, summer: Sun, problem: TriangleAlert,
  }[status.kind];

  const diff = status.diff;
  const gap = diff === null || status.kind === 'problem' ? null
    : Math.abs(diff) < 0.15 ? t('heat.onTarget')
      : diff > 0 ? t('heat.over', { n: fmt(diff) }) : t('heat.under', { n: fmt(diff) });
  const gapTone = diff === null ? '' : diff >= 0.15 ? 'over' : diff <= -0.15 ? 'under' : 'on';

  return (
    <div className={`home-heat-status home-heat-status--${status.kind}`}>
      {gap && (
        <span className={`home-heat-gap home-heat-gap--${gapTone}`}>
          {gapTone === 'under' ? <Snowflake size={16} /> : gapTone === 'over' ? <Flame size={16} /> : null}
          {gap}
        </span>
      )}
      <span className="home-heat-mode"><Icon size={16} /> {label}</span>
    </div>
  );
}
