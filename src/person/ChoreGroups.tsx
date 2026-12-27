import type { ComponentProps } from 'react';
import { chorePeriod, type ChorePeriod } from '../api/chore-due';
import { useTranslation } from '../i18n';
import { ChoreTicks } from './ChoreTicks';

const GROUPS = [
  ['daily', 'chores.groupDaily'],
  ['weekly', 'chores.groupWeekly'],
  ['monthly', 'chores.groupMonthly'],
] as const satisfies ReadonlyArray<readonly [ChorePeriod, string]>;

/** Fork: one person's chores under Today (one-time ones too), This week and This month, each with its own progress. */
export function ChoreGroups({ chores, ...rest }: ComponentProps<typeof ChoreTicks>) {
  const { t } = useTranslation();
  return (
    <>
      {GROUPS.map(([period, label]) => {
        const list = chores.filter((c) => chorePeriod(c) === period);
        if (list.length === 0) return null;
        const done = list.filter((c) => rest.api.isChoreCompletedToday(c.id, rest.memberId)).length;
        return (
          <section key={period} className="chore-group" aria-label={t(label)}>
            <header className="chore-group-head">
              <h3 className="chore-group-title">{t(label)}</h3>
              <div className="person-progress" aria-hidden="true"><span style={{ width: `${(done / list.length) * 100}%` }} /></div>
              <span className="person-chores-count">{done}/{list.length}</span>
            </header>
            <ChoreTicks chores={list} {...rest} />
          </section>
        );
      })}
    </>
  );
}
