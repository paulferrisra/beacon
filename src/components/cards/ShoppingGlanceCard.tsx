import { useEffect, useState } from 'react';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import { useTranslation } from '../../i18n';
import { loadData } from '../../api/beacon-store';
import { callHaService } from '../../api/ha-rest';

interface Item { summary: string; status: string; listId?: string }

const POLL_MS = 60_000;

async function openItems(listId: string): Promise<string[]> {
  if (listId.startsWith('todo.')) {
    const result = await callHaService('todo', 'get_items', { entity_id: listId }, true) as {
      service_response?: Record<string, { items?: Item[] }>;
    };
    return (result?.service_response?.[listId]?.items ?? [])
      .filter((i) => i.status === 'needs_action')
      .map((i) => i.summary);
  }
  const tasks = await loadData<unknown>('beacon-local-tasks', []);
  return (Array.isArray(tasks) ? tasks as Item[] : [])
    .filter((i) => i.listId === listId && i.status === 'needs_action')
    .map((i) => i.summary);
}

/** Fork: how many things are on the shopping list, and the newest two. */
export function ShoppingGlanceCard({ context }: DashboardCardProps) {
  const { t } = useTranslation();
  const listId = context.groceryListId || 'beacon-shopping';
  const [items, setItems] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => openItems(listId).then((list) => { if (!cancelled) setItems(list); }).catch(() => {});
    load();
    const timer = setInterval(load, POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [listId]);

  if (items === null) return null;
  const open = context.onOpenView ? () => context.onOpenView?.('grocery') : undefined;
  const newest = items.slice(-2).reverse();

  return (
    <section className="dash-sidebar-section glance-card" aria-label={t('shoppingGlance.title')}>
      <h3 className="dash-sidebar-heading">{t('shoppingGlance.title')}</h3>
      <button type="button" className="shopping-glance" onClick={open} disabled={!open}>
        <span className="shopping-glance-count">{items.length}</span>
        <span className="shopping-glance-list">
          <span className="shopping-glance-label">{items.length === 0 ? t('shoppingGlance.empty') : t('shoppingGlance.toGet')}</span>
          {newest.map((name, i) => <span key={`${name}-${i}`} className="shopping-glance-item">{name}</span>)}
        </span>
      </button>
    </section>
  );
}
