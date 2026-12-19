import { Check } from 'lucide-react';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import { useTranslation } from '../../i18n';

const MAX_PER_LIST = 6;

/**
 * Fork: open items from the lists marked "Show on dashboard" on the Lists
 * board, one small group per list. Hidden when nothing is open.
 */
export function DashListsCard({ context }: DashboardCardProps) {
  const { t } = useTranslation();
  const open = context.todoItems.filter((i) => i.status === 'needs_action');
  if (open.length === 0) return null;
  const groups = new Map<string, { name: string; items: typeof open }>();
  for (const item of open) {
    const key = item.listId ?? 'local';
    const group = groups.get(key) ?? { name: item.listName ?? t('dashboard.tasks'), items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return (
    <section className="dash-sidebar-section dash-lists-card" aria-label={t('nav.grocery')}>
      {[...groups.entries()].map(([key, group]) => (
        <div key={key} className="dash-lists-group">
          <button type="button" className="dash-sidebar-heading dash-lists-heading" onClick={() => context.onOpenView?.('grocery')}>
            {group.name}
          </button>
          <ul className="dash-lists-items">
            {group.items.slice(0, MAX_PER_LIST).map((item) => (
              <li key={item.uid}>
                <button type="button" className="dash-lists-item" onClick={() => context.onToggleTodo?.(item.uid, item.status, item.listId)}>
                  <span className="dash-lists-box" aria-hidden="true"><Check size={12} strokeWidth={3} /></span>
                  <span>{item.summary}</span>
                </button>
              </li>
            ))}
          </ul>
          {group.items.length > MAX_PER_LIST && (
            <p className="dash-lists-more">{t('lists.more', { count: group.items.length - MAX_PER_LIST })}</p>
          )}
        </div>
      ))}
    </section>
  );
}
