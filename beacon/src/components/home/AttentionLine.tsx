/**
 * Fork: one line on the dashboard when something the house relies on has
 * stopped answering or is running out of battery. Nothing shows when all is well.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { getAllEntityStates, hasToken } from '../../api/ha-rest';
import { attentionItems, trackMissing, watchedEntities, type AttentionItem } from '../../home-control/attention';
import type { HomeControlSettings } from '../../home-control/settings';
import type { HaState } from '../../home-control/useHomeControl';
import { useTranslation } from '../../i18n';

const POLL_MS = 60_000;

export function AttentionLine({ settings }: { settings: HomeControlSettings }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<AttentionItem[]>([]);
  const missing = useRef<Record<string, number>>({});
  const ids = useMemo(() => watchedEntities(settings), [settings]);

  useEffect(() => {
    if (!hasToken() || ids.length === 0) {
      setItems([]);
      return undefined;
    }
    let alive = true;
    const read = async () => {
      const rows = await getAllEntityStates() as HaState[];
      // An empty answer means Home Assistant itself didn't reply, not that everything is gone.
      if (!alive || rows.length === 0) return;
      const wanted = new Set(ids);
      const states = Object.fromEntries(rows.filter((row) => wanted.has(row.entity_id)).map((row) => [row.entity_id, row]));
      const now = Date.now();
      missing.current = trackMissing(ids, states, missing.current, now);
      setItems(attentionItems(settings, states, missing.current, now));
    };
    void read();
    const timer = setInterval(() => { void read(); }, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [ids, settings]);

  if (items.length === 0) return null;
  const text = (item: AttentionItem) => {
    if (item.kind === 'heating') return t('attention.heating');
    if (item.kind === 'battery') return item.detail ? t('attention.batteryAt', { name: item.name, level: item.detail }) : t('attention.battery', { name: item.name });
    if (item.kind === 'vacuum') return item.detail ? `${t('attention.vacuum')} (${item.detail})` : t('attention.vacuum');
    return t('attention.offline', { name: item.name });
  };
  return (
    <div className="attention-line" role="status">
      <TriangleAlert size={18} aria-hidden="true" />
      <span>{items.map(text).join(' · ')}</span>
    </div>
  );
}
