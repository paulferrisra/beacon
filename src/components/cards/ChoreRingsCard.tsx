import { Check } from 'lucide-react';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import { useTranslation } from '../../i18n';
import { choreRings } from '../../today/model';

const R = 20;
const C = 2 * Math.PI * R;

/** Fork: a progress ring per person for today's chores. Tap to open Chores. */
export function ChoreRingsCard({ context }: DashboardCardProps) {
  const { t } = useTranslation();
  const rings = choreRings(context.filteredChores, context.completedChoreIds, context.members, t('choreRings.anyone'));
  if (rings.length === 0) return null;
  const open = context.onOpenView ? () => context.onOpenView?.('chores') : undefined;

  return (
    <section className="dash-sidebar-section glance-card" aria-label={t('choreRings.title')}>
      <h3 className="dash-sidebar-heading">{t('choreRings.title')}</h3>
      <button type="button" className="chore-rings" onClick={open} disabled={!open}>
        {rings.map((ring) => {
          const complete = ring.total > 0 && ring.done >= ring.total;
          const fraction = ring.total > 0 ? ring.done / ring.total : 0;
          return (
            <span key={ring.id} className={`chore-ring ${complete ? 'chore-ring--done' : ''} ${ring.done === 0 ? 'chore-ring--empty' : ''}`} style={{ '--ring-color': ring.color } as React.CSSProperties}>
              <span className="chore-ring-dial">
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <circle className="chore-ring-track" cx="24" cy="24" r={R} />
                  <circle
                    className="chore-ring-fill"
                    cx="24"
                    cy="24"
                    r={R}
                    strokeDasharray={`${C * fraction} ${C}`}
                    transform="rotate(-90 24 24)"
                  />
                </svg>
                <span className="chore-ring-value">
                  {complete ? <Check size={20} strokeWidth={3} /> : `${ring.done}/${ring.total}`}
                </span>
              </span>
              <span className="chore-ring-name">{ring.name}</span>
            </span>
          );
        })}
      </button>
    </section>
  );
}
