import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Plus, RotateCcw } from 'lucide-react';
import { AnyListClient } from '../api/anylist';
import { callHaService, hasToken } from '../api/ha-rest';
import { useTranslation } from '../i18n';
import type { GroceryList } from '../types/grocery';

interface TodoItem {
  uid: string;
  summary: string;
  status: 'needs_action' | 'completed';
}

/**
 * Fork: every Home Assistant to-do list side by side. With Google Keep Sync,
 * each synced Keep list is one of these, so ticks and resets go back to Keep.
 */
export function ListsBoard({ tabs, firstListId }: { tabs?: React.ReactNode; firstListId?: string }) {
  const { t } = useTranslation();
  const [lists, setLists] = useState<GroceryList[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!hasToken()) { setLists([]); return; }
    new AnyListClient().getLists()
      .then((found) => { if (!cancelled) setLists(found); })
      .catch(() => { if (!cancelled) setLists([]); });
    return () => { cancelled = true; };
  }, []);

  const ordered = useMemo(() => (lists ?? []).slice().sort((a, b) => (
    (a.id === firstListId ? -1 : b.id === firstListId ? 1 : 0) || a.name.localeCompare(b.name, 'sv')
  )), [lists, firstListId]);

  return (
    <div className="lists-board">
      {tabs ? <header className="lists-board-header">{tabs}</header> : null}
      {lists === null ? (
        <p className="lists-board-note">{t('grocery.loadingItems')}</p>
      ) : ordered.length === 0 ? (
        <p className="lists-board-note">{t('lists.none')}</p>
      ) : (
        <div className="lists-board-columns">
          {ordered.map((list) => <ListColumn key={list.id} id={list.id} name={list.name} />)}
        </div>
      )}
    </div>
  );
}

function ListColumn({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<TodoItem[] | null>(null);
  const [text, setText] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await callHaService('todo', 'get_items', { entity_id: id }, true) as {
        service_response?: Record<string, { items?: TodoItem[] }>;
      };
      setItems(result?.service_response?.[id]?.items ?? []);
    } catch {
      setItems((prev) => prev ?? []);
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  const open = (items ?? []).filter((i) => i.status === 'needs_action');
  const done = (items ?? []).filter((i) => i.status === 'completed');

  const setStatus = async (targets: TodoItem[], status: TodoItem['status']) => {
    const uids = new Set(targets.map((i) => i.uid));
    setItems((prev) => (prev ?? []).map((i) => (uids.has(i.uid) ? { ...i, status } : i)));
    await Promise.all(targets.map((i) => callHaService('todo', 'update_item', { entity_id: id, item: i.uid, status }).catch(() => {})));
    window.setTimeout(() => { void load(); }, 600);
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const summary = text.trim();
    if (!summary) return;
    setText('');
    setItems((prev) => [...(prev ?? []), { uid: `temp-${Date.now()}`, summary, status: 'needs_action' }]);
    await callHaService('todo', 'add_item', { entity_id: id, item: summary }).catch(() => {});
    window.setTimeout(() => { void load(); }, 600);
  };

  const reset = () => {
    if (!confirmReset) { setConfirmReset(true); return; }
    setConfirmReset(false);
    void setStatus(done, 'needs_action');
  };

  return (
    <section className="list-column" aria-label={name}>
      <header className="list-column-head">
        <h2 className="list-column-name">{name}</h2>
        {items !== null && <span className="list-column-count">{open.length}</span>}
      </header>
      <form className="list-column-add" onSubmit={(e) => { void add(e); }}>
        <input
          className="list-column-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('grocery.addItemPlaceholder')}
          aria-label={t('lists.addTo', { name })}
        />
        <button type="submit" className="list-column-add-btn" disabled={!text.trim()} aria-label={t('lists.addTo', { name })}>
          <Plus size={18} />
        </button>
      </form>
      {items === null ? null : (
        <ul className="list-column-items">
          {open.map((item) => (
            <li key={item.uid}>
              <button type="button" className="list-item" onClick={() => { void setStatus([item], 'completed'); }}>
                <span className="list-item-box" aria-hidden="true" />
                <span className="list-item-text">{item.summary}</span>
              </button>
            </li>
          ))}
          {open.length === 0 && <li className="list-column-empty">{done.length > 0 ? t('lists.allDone') : t('grocery.empty')}</li>}
        </ul>
      )}
      {done.length > 0 && (
        <div className="list-column-done">
          <div className="list-column-done-bar">
            <button type="button" className="list-column-done-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
              {showDone ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              {t('lists.done', { count: done.length })}
            </button>
            <button type="button" className={`list-column-reset${confirmReset ? ' list-column-reset--confirm' : ''}`} onClick={reset}>
              <RotateCcw size={14} /> {confirmReset ? t('lists.resetConfirm', { count: done.length }) : t('lists.reset')}
            </button>
          </div>
          {showDone && (
            <ul className="list-column-items list-column-items--done">
              {done.map((item) => (
                <li key={item.uid}>
                  <button type="button" className="list-item list-item--done" onClick={() => { void setStatus([item], 'needs_action'); }}>
                    <span className="list-item-box" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                    <span className="list-item-text">{item.summary}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
