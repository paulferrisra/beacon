import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, EyeOff, LayoutDashboard, MoreHorizontal, Plus, RotateCcw, ShoppingCart } from 'lucide-react';
import { AnyListClient } from '../api/anylist';
import type { HomeAssistantClient } from '../api/homeassistant';
import { callHaService, hasToken } from '../api/ha-rest';
import { useLocalTasks } from '../hooks/useLocalTasks';
import type { BeaconSettings } from '../hooks/useSettings';
import { useTranslation } from '../i18n';
import { orderLists, type BoardList } from './lists-board';
import { ShoppingDraft } from './ShoppingDraft';

interface TodoItem {
  uid: string;
  summary: string;
  status: 'needs_action' | 'completed';
}

type LocalApi = ReturnType<typeof useLocalTasks>;

interface ListsBoardProps {
  settings: BeaconSettings;
  onUpdateSettings: (patch: Partial<BeaconSettings>) => void;
  /** Fork: for the shopping draft's photo check. */
  getClient: () => HomeAssistantClient | null;
}

/**
 * Fork: the Lists view. Every list side by side – Home Assistant to-do lists
 * (Google Keep lists arrive this way through Keep Sync) and Beacon's own.
 * Tap a title to focus on one list. Lists can be moved, put away and brought back.
 */
export function ListsBoard({ settings, onUpdateSettings, getClient }: ListsBoardProps) {
  const { t } = useTranslation();
  const local = useLocalTasks();
  const [haLists, setHaLists] = useState<BoardList[] | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [sheet, setSheet] = useState<'saved' | 'new' | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!hasToken()) { setHaLists([]); return; }
    new AnyListClient().getLists()
      .then((found) => { if (!cancelled) setHaLists(found.map((l) => ({ id: l.id, name: l.name, source: 'ha' as const }))); })
      .catch(() => { if (!cancelled) setHaLists([]); });
    return () => { cancelled = true; };
  }, []);

  const all = useMemo<BoardList[]>(() => [
    ...(haLists ?? []),
    ...local.lists.map((l) => ({ id: l.id, name: l.name, source: 'local' as const })),
  ], [haLists, local.lists]);

  const hidden = settings.listsHidden ?? [];
  const ordered = useMemo(() => orderLists(all, settings.listsOrder ?? []), [all, settings.listsOrder]);
  const shown = ordered.filter((l) => !hidden.includes(l.id));
  const saved = ordered.filter((l) => hidden.includes(l.id));
  const shoppingId = settings.defaultGroceryList || 'beacon-shopping';
  const dashboardIds = settings.dashboardTaskLists ?? ['beacon-todo'];

  const move = (id: string, step: -1 | 1) => {
    const ids = shown.map((l) => l.id);
    const i = ids.indexOf(id);
    const j = i + step;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    // Put-away lists keep their place after the shown ones.
    onUpdateSettings({ listsOrder: [...ids, ...saved.map((l) => l.id)] });
  };
  const putAway = (id: string) => {
    onUpdateSettings({ listsHidden: [...hidden.filter((h) => h !== id), id] });
    if (focused === id) setFocused(null);
  };
  const bringBack = (id: string) => {
    // Comes back at the end of the board.
    const rest = ordered.map((l) => l.id).filter((x) => x !== id && !hidden.includes(x));
    onUpdateSettings({
      listsHidden: hidden.filter((h) => h !== id),
      listsOrder: [...rest, id, ...saved.map((l) => l.id).filter((x) => x !== id)],
    });
  };
  const toggleDashboard = (id: string) => {
    onUpdateSettings({ dashboardTaskLists: dashboardIds.includes(id) ? dashboardIds.filter((x) => x !== id) : [...dashboardIds, id] });
  };

  const column = (list: BoardList, big = false) => {
    const index = shown.findIndex((l) => l.id === list.id);
    return (
      <ListColumn
        key={list.id}
        list={list}
        local={local}
        big={big}
        shopping={list.id === shoppingId}
        onDashboard={dashboardIds.includes(list.id)}
        onFocus={big ? undefined : () => setFocused(list.id)}
        menu={{
          left: index > 0 ? () => move(list.id, -1) : undefined,
          right: index >= 0 && index < shown.length - 1 ? () => move(list.id, 1) : undefined,
          shopping: list.id === shoppingId ? undefined : () => onUpdateSettings({ defaultGroceryList: list.id }),
          dashboard: () => toggleDashboard(list.id),
          putAway: () => putAway(list.id),
        }}
      />
    );
  };

  const focusedList = focused ? ordered.find((l) => l.id === focused) : undefined;

  if (drafting) {
    return (
      <ShoppingDraft
        listId={shoppingId}
        getClient={getClient}
        aiTaskEntityId={settings.magicImportAiTaskEntity}
        locale={settings.locale}
        onBack={() => setDrafting(false)}
        onListChanged={() => { void local.refresh(); }}
      />
    );
  }

  return (
    <div className="lists-board">
      <header className="lists-board-header">
        {focusedList ? (
          <button type="button" className="lists-board-back" onClick={() => setFocused(null)}>
            <ArrowLeft size={18} /> {t('lists.allTab')}
          </button>
        ) : (
          <h1 className="lists-board-title">{t('nav.grocery')}</h1>
        )}
        {!focusedList && (
          <div className="lists-board-tools">
            <button type="button" className="lists-board-tool" onClick={() => setDrafting(true)}>
              <ShoppingCart size={16} /> {t('shop.open')}
            </button>
            {saved.length > 0 && (
              <button type="button" className="lists-board-tool" onClick={() => setSheet('saved')}>
                {t('lists.saved', { count: saved.length })}
              </button>
            )}
            <button type="button" className="lists-board-tool" onClick={() => setSheet('new')}>
              <Plus size={16} /> {t('lists.newList')}
            </button>
          </div>
        )}
      </header>
      {haLists === null ? (
        <p className="lists-board-note">{t('grocery.loadingItems')}</p>
      ) : focusedList ? (
        <div className="lists-board-focus">{column(focusedList, true)}</div>
      ) : shown.length === 0 ? (
        <p className="lists-board-note">{t('lists.none')}</p>
      ) : (
        <div className="lists-board-columns">{shown.map((list) => column(list))}</div>
      )}

      {sheet === 'saved' && (
        <Sheet title={t('lists.savedTitle')} onClose={() => setSheet(null)}>
          <ul className="lists-sheet-list">
            {saved.map((list) => (
              <li key={list.id}>
                <span>{list.name}</span>
                <button type="button" className="btn btn--primary btn--sm" onClick={() => { bringBack(list.id); if (saved.length <= 1) setSheet(null); }}>
                  {t('lists.show')}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {sheet === 'new' && (
        <NewListSheet
          onCreate={(name) => { local.addList(name); setSheet(null); }}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

interface ColumnMenu {
  left?: () => void;
  right?: () => void;
  shopping?: () => void;
  dashboard: () => void;
  putAway: () => void;
}

function ListColumn({ list, local, big, shopping, onDashboard, onFocus, menu }: {
  list: BoardList;
  local: LocalApi;
  big: boolean;
  shopping: boolean;
  onDashboard: boolean;
  onFocus?: () => void;
  menu: ColumnMenu;
}) {
  const { t } = useTranslation();
  const [haItems, setHaItems] = useState<TodoItem[] | null>(null);
  const [text, setText] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isHa = list.source === 'ha';

  const load = useCallback(async () => {
    if (!isHa) return;
    try {
      const result = await callHaService('todo', 'get_items', { entity_id: list.id }, true) as {
        service_response?: Record<string, { items?: TodoItem[] }>;
      };
      setHaItems(result?.service_response?.[list.id]?.items ?? []);
    } catch {
      setHaItems((prev) => prev ?? []);
    }
  }, [isHa, list.id]);

  useEffect(() => {
    if (!isHa) return;
    void load();
    const timer = window.setInterval(() => { void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [isHa, load]);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  const items: TodoItem[] | null = isHa
    ? haItems
    : local.getTasksForList(list.id).map((task) => ({ uid: task.id, summary: task.summary, status: task.status }));
  const open = (items ?? []).filter((i) => i.status === 'needs_action');
  const done = (items ?? []).filter((i) => i.status === 'completed');

  const setStatus = async (targets: TodoItem[], status: TodoItem['status']) => {
    if (!isHa) {
      for (const item of targets) if (item.status !== status) local.toggleTask(item.uid);
      return;
    }
    const uids = new Set(targets.map((i) => i.uid));
    setHaItems((prev) => (prev ?? []).map((i) => (uids.has(i.uid) ? { ...i, status } : i)));
    await Promise.all(targets.map((i) => callHaService('todo', 'update_item', { entity_id: list.id, item: i.uid, status }).catch(() => {})));
    window.setTimeout(() => { void load(); }, 600);
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const summary = text.trim();
    if (!summary) return;
    setText('');
    if (!isHa) { local.addTask(list.id, summary); return; }
    setHaItems((prev) => [...(prev ?? []), { uid: `temp-${Date.now()}`, summary, status: 'needs_action' }]);
    await callHaService('todo', 'add_item', { entity_id: list.id, item: summary }).catch(() => {});
    window.setTimeout(() => { void load(); }, 600);
  };

  const reset = () => {
    if (!confirmReset) { setConfirmReset(true); return; }
    setConfirmReset(false);
    void setStatus(done, 'needs_action');
  };

  return (
    <section className={`list-column${big ? ' list-column--big' : ''}`} aria-label={list.name}>
      <header className="list-column-head">
        {onFocus ? (
          <button type="button" className="list-column-name list-column-name--button" onClick={onFocus}>{list.name}</button>
        ) : (
          <h2 className="list-column-name">{list.name}</h2>
        )}
        {shopping && <span className="list-column-tag" title={t('lists.shoppingTag')}><ShoppingCart size={14} aria-label={t('lists.shoppingTag')} /></span>}
        {onDashboard && <span className="list-column-tag" title={t('lists.dashboardTag')}><LayoutDashboard size={14} aria-label={t('lists.dashboardTag')} /></span>}
        {items !== null && <span className="list-column-count">{open.length}</span>}
        <ColumnMenuButton open={menuOpen} setOpen={setMenuOpen} menu={menu} onDashboard={onDashboard} name={list.name} />
      </header>
      <form className="list-column-add" onSubmit={(e) => { void add(e); }}>
        <input
          className="list-column-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('grocery.addItemPlaceholder')}
          aria-label={t('lists.addTo', { name: list.name })}
        />
        <button type="submit" className="list-column-add-btn" disabled={!text.trim()} aria-label={t('lists.addTo', { name: list.name })}>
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
          {open.length === 0 && <li className="list-column-empty">{done.length > 0 ? t('lists.allDone') : t('lists.empty')}</li>}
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

function ColumnMenuButton({ open, setOpen, menu, onDashboard, name }: {
  open: boolean;
  setOpen: (v: boolean) => void;
  menu: ColumnMenu;
  onDashboard: boolean;
  name: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open, setOpen]);
  const run = (fn?: () => void) => () => { setOpen(false); fn?.(); };
  return (
    <div className="list-menu" ref={ref}>
      <button type="button" className="list-menu-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('lists.menu', { name })}>
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <div className="list-menu-pop" role="menu">
          {menu.left && <button type="button" role="menuitem" onClick={run(menu.left)}><ChevronLeft size={16} /> {t('lists.moveLeft')}</button>}
          {menu.right && <button type="button" role="menuitem" onClick={run(menu.right)}><ChevronRight size={16} /> {t('lists.moveRight')}</button>}
          {menu.shopping && <button type="button" role="menuitem" onClick={run(menu.shopping)}><ShoppingCart size={16} /> {t('lists.useForShopping')}</button>}
          <button type="button" role="menuitem" onClick={run(menu.dashboard)}>
            <LayoutDashboard size={16} /> {onDashboard ? t('lists.offDashboard') : t('lists.onDashboard')}
          </button>
          <button type="button" role="menuitem" onClick={run(menu.putAway)}><EyeOff size={16} /> {t('lists.putAway')}</button>
        </div>
      )}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button type="button" className="modal-close" onClick={onClose}>&#x2715;</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function NewListSheet({ onCreate, onClose }: { onCreate: (name: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  return (
    <Sheet title={t('lists.newList')} onClose={onClose}>
      <form className="lists-new" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onCreate(name.trim()); }}>
        <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('lists.newListPlaceholder')} autoFocus />
        <button type="submit" className="btn btn--primary" disabled={!name.trim()}>{t('lists.create')}</button>
      </form>
      <p className="lists-new-note">{t('lists.keepNote')}</p>
    </Sheet>
  );
}
