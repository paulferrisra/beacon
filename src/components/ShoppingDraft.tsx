import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Camera, Check, Minus, Plus, ShoppingCart, Tag, X } from 'lucide-react';
import type { HomeAssistantClient } from '../api/homeassistant';
import { BeaconActionError } from '../api/ha-rest';
import { localDayKey } from '../api/date-keys';
import { openListItems, setListItems, type OpenListItem } from '../api/grocery-write';
import { useMealPlans } from '../hooks/useMealPlans';
import { useTranslation } from '../i18n';
import { beaconMediaFilename, importFileKind, MAX_IMPORT_BYTES } from '../import/files';
import { heicToJpeg } from '../import/heic';
import { filePickerAvailable } from '../native';
import { useCookbook } from '../recipes/useCookbook';
import { dinnersToShop } from '../shopping/dinners';
import { buildDraft, productFromInput, productIdeas, type DraftItem, type Reason } from '../shopping/draft';
import { amountText } from '../shopping/parse';
import { checkPhotos, MAX_PHOTOS, type Level } from '../shopping/photo-check';
import { basketQty, importWillysOrders, productFromWillys, willysBasket, willysSearch, willysStatus, type WillysProduct } from '../shopping/willys';
import { lookForTicks } from '../shopping/ticks';
import { currentStore, readShopping, shoppingStoreOf, updateShopping, type ShopProduct, type ShoppingOrder, type ShoppingStore, type Side } from '../shopping/store';
import { allChoices } from './dinners/choices';
import { agoText } from './dinners/reason';

interface ShoppingDraftProps {
  listId: string;
  getClient: () => HomeAssistantClient | null;
  aiTaskEntityId: string;
  locale: string;
  onBack: () => void;
  /** The list changed underneath the Lists screen. */
  onListChanged: () => void;
}

/**
 * Fork: the shopping draft. The shopping list, the next seven days' dinners
 * and the usual things that are due, split into Buy, Probably have (Beacon's
 * guess) and Have (someone said so).
 */
export function ShoppingDraft({ listId, getClient, aiTaskEntityId, locale, onBack, onListChanged }: ShoppingDraftProps) {
  const { t } = useTranslation();
  const today = localDayKey();
  const { entries, recipes: plannerRecipes, loaded: mealsLoaded } = useMealPlans();
  const { recipes: cookbook, loaded: cookbookLoaded } = useCookbook();
  const [list, setList] = useState<OpenListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [store, setStore] = useState<ShoppingStore | null>(null);
  const [seen, setSeen] = useState<Map<string, Level> | null>(null);
  const [checking, setChecking] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [picking, setPicking] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ order: ShoppingOrder; uids: string[]; before: ShoppingStore } | null>(null);
  const [saveError, setSaveError] = useState(false);
  // Willys, once someone has signed in under Settings.
  const [willys, setWillys] = useState(false);
  const [filling, setFilling] = useState(false);
  const [basket, setBasket] = useState<{ count: number; missing: string[]; total: string } | null>(null);
  const [basketError, setBasketError] = useState('');

  const load = useCallback(async () => {
    try {
      await lookForTicks(listId);
      const [items, stored] = await Promise.all([openListItems(listId), readShopping()]);
      setList(items);
      setStore(stored);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [listId]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);
  // Past Willys orders, once a day. Quiet when it can't: the draft works without.
  useEffect(() => {
    let gone = false;
    void (async () => {
      const status = await willysStatus();
      if (gone || !status.saved) return;
      setWillys(true);
      const stored = await readShopping();
      if (status.refused || stored.willys.asked === today) return;
      if (await importWillysOrders(stored, today) > 0 && !gone) await load();
    })().catch(() => {});
    return () => { gone = true; };
  }, [load, today]);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const choices = useMemo(() => allChoices(cookbook, plannerRecipes), [cookbook, plannerRecipes]);
  const dinners = useMemo(() => dinnersToShop(entries, choices), [entries, choices]);
  const live = useMemo(() => currentStore(store ?? shoppingStoreOf(null), today), [store, today]);
  const draft = useMemo(() => buildDraft({ list: list ?? [], dinners, store: live, today }), [list, dinners, live, today]);
  const buy = draft.filter((item) => item.side === 'buy');
  const maybe = draft.filter((item) => item.side === 'maybe');
  const have = draft.filter((item) => item.side === 'have');
  const spotted = buy.filter((item) => seen?.get(item.key) === 'plenty');
  const ready = list !== null && store !== null && mealsLoaded && cookbookLoaded;

  const change = (next: (store: ShoppingStore) => ShoppingStore) => {
    setStore((prev) => next(prev ?? shoppingStoreOf(null)));
    return updateShopping((stored) => next(currentStore(stored, today)));
  };
  const move = (items: DraftItem[], to: Side) => {
    void change((s) => ({ ...s, choices: { ...s.choices, ...Object.fromEntries(items.map((item) => [item.key, { to, date: today, ...(to === 'have' ? { uids: item.uids } : {}) }])) } }));
  };
  const setCount = (item: DraftItem, n: number) => {
    void change((s) => ({ ...s, counts: { ...s.counts, [item.key]: { n, date: today } } }));
  };
  const setProduct = (key: string, product: ShopProduct | null) => {
    void change((s) => {
      const products = { ...s.products };
      if (product) products[key] = product; else delete products[key];
      return { ...s, products };
    });
    setPicking(null);
  };

  const forWillys = buy.filter((item) => item.product?.code);
  const fillWillys = async () => {
    setFilling(true);
    setBasketError('');
    setBasket(null);
    try {
      const result = await willysBasket(forWillys.map((item) => ({ code: item.product!.code!, qty: basketQty(item) })));
      setBasket({
        count: forWillys.filter((item) => result.inBasket.includes(item.product!.code!)).length,
        missing: forWillys.filter((item) => result.missing.includes(item.product!.code!)).map((item) => item.name),
        total: result.total,
      });
    } catch (err) {
      setBasketError(willysError(err, t));
    } finally {
      setFilling(false);
    }
  };

  const placeOrder = async () => {
    if (!confirming) { setConfirming(true); return; }
    setConfirming(false);
    setSaving(true);
    setSaveError(false);
    const order: ShoppingOrder = {
      date: today,
      items: buy.map(({ key, name, product, count }) => ({
        key,
        name,
        ...(product ? { product } : {}),
        ...(count ? { qty: count.n } : {}),
        ...(count?.loose ? { loose: true } : {}),
      })),
    };
    // What you have comes off the list too. An item like "salt and pepper" stays while part of it is a guess.
    const kept = new Set(maybe.flatMap((item) => item.uids));
    const before = live;
    const uids = [...new Set([...buy, ...have].flatMap((item) => item.uids))].filter((uid) => !kept.has(uid));
    try {
      const left = <V,>(all: Record<string, V>) => Object.fromEntries(Object.entries(all).filter(([key]) => !order.items.some((item) => item.key === key)));
      // Saved first, so the ticks below aren't taken for a second shop.
      await change((s) => ({
        ...s,
        orders: [...s.orders, order],
        choices: Object.fromEntries(Object.entries(left(s.choices)).map(([key, choice]) => [key, choice.uids ? { ...choice, uids: [] } : choice])),
        counts: left(s.counts),
        fromDinners: left(s.fromDinners),
        settled: { ...s.settled, ...Object.fromEntries(uids.map((uid) => [uid, today])) },
      }));
      setSaved({ order, uids, before });
      setSeen(null);
      await setListItems(listId, uids, true);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
      onListChanged();
      await load();
    }
  };
  const undoOrder = async () => {
    if (!saved) return;
    const { before } = saved;
    const mine = JSON.stringify(saved.order);
    setSaved(null);
    try {
      await setListItems(listId, saved.uids, false);
      await change((s) => {
        const at = s.orders.map((order) => JSON.stringify(order)).lastIndexOf(mine);
        return at < 0 ? s : {
          ...s,
          orders: s.orders.filter((_, i) => i !== at),
          choices: { ...s.choices, ...before.choices },
          counts: { ...before.counts, ...s.counts },
          settled: Object.fromEntries(Object.entries(s.settled).filter(([uid]) => !saved.uids.includes(uid))),
          fromDinners: { ...before.fromDinners, ...s.fromDinners },
        };
      });
    } catch {
      setSaveError(true);
    }
    onListChanged();
    await load();
  };

  const readPhotos = async (files: File[]) => {
    if (files.length === 0) return;
    setPhotoError('');
    setChecking(true);
    try {
      const photos = [];
      for (const file of files.slice(0, MAX_PHOTOS)) {
        const kind = importFileKind(file);
        if (kind !== 'jpeg' && kind !== 'png' && kind !== 'heic') throw new Error('not_a_photo');
        const blob = kind === 'heic' ? await heicToJpeg(file) : file;
        if (blob.size > MAX_IMPORT_BYTES) throw new Error('too_large');
        photos.push({ blob, mime: kind === 'png' ? 'image/png' : 'image/jpeg', filename: beaconMediaFilename(kind === 'png' ? 'png' : 'jpg') });
      }
      setSeen(await checkPhotos(getClient, aiTaskEntityId, photos, draft.map(({ key, name, sv }) => ({ key, name, sv }))));
    } catch {
      setPhotoError(t('shop.photoFailed'));
    } finally {
      setChecking(false);
    }
  };

  const reasonText = (reason: Reason): string => {
    switch (reason.type) {
      case 'list': return t('shop.onList');
      case 'dinner': {
        const [y, m, d] = reason.date.split('-').map(Number);
        const day = new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short' });
        return `${day}: ${reason.name}`;
      }
      case 'usual': return reason.qty
        ? t('shop.usualQty', { n: reason.qty, days: reason.every })
        : t('shop.usual', { every: reason.every });
      case 'bought': {
        const when = agoText(reason.ago, t).toLowerCase();
        return reason.qty ? t('shop.boughtQty', { n: reason.qty, when }) : t('shop.bought', { when });
      }
      case 'checked': return t('shop.checked', { when: agoText(reason.ago, t).toLowerCase() });
      case 'pantry': return t('shop.pantry');
    }
  };

  const row = (item: DraftItem) => {
    const { count } = item;
    // "Onions 2" next to a counter that says 2 is one 2 too many.
    const said = item.side === 'buy' && count && Object.keys(item.amounts).every((unit) => ['', 'can', 'pack', 'bunch', 'head'].includes(unit))
      && Object.values(item.amounts).reduce((sum, n) => sum + Math.ceil(n - 0.01), 0) === count.n;
    const amount = said ? '' : amountText(item.amounts);
    const level = seen?.get(item.key);
    return (
      <li key={item.key} className="shop-row">
        <div className="shop-row-body">
          <span className="shop-row-name">
            {item.name}
            {amount && <span className="shop-row-amount">{amount}</span>}
            {item.sv && item.sv.toLowerCase() !== item.name.toLowerCase() && <span className="shop-row-sv">{item.sv}</span>}
          </span>
          <span className="shop-row-why">{item.reasons.map(reasonText).join(' · ')}</span>
          {level && <span className="shop-row-seen"><Camera size={14} aria-hidden="true" /> {t(level === 'plenty' ? 'shop.seen' : 'shop.nearlyOut')}</span>}
          <div className="shop-row-tools">
          {item.side === 'buy' && (
            <span className="shop-row-count" role="group" aria-label={t('shop.howMany', { item: item.name })}>
              <button type="button" disabled={!count || count.n <= 1} onClick={() => setCount(item, count!.n - 1)} aria-label={`${t('shop.fewer')}: ${item.name}`}><Minus size={16} /></button>
              <span aria-live="polite">{count?.n ?? '–'}</span>
              <button type="button" onClick={() => setCount(item, (count?.n ?? 0) + 1)} aria-label={`${t('shop.more')}: ${item.name}`}><Plus size={16} /></button>
            </span>
          )}
          <button type="button" className={`shop-row-product${item.product ? ' shop-row-product--set' : ''}`} onClick={() => setPicking(item.key)}>
            <Tag size={14} aria-hidden="true" /> {item.product?.name ?? t('shop.pickProduct')}
          </button>
          </div>
        </div>
        <div className="shop-row-moves">
          {item.side !== 'have' && (
            <button type="button" className="shop-row-move" onClick={() => move([item], 'have')} aria-label={`${t('shop.haveIt')}: ${item.name}`}>{t('shop.haveIt')}</button>
          )}
          {item.side !== 'buy' && (
            <button type="button" className="shop-row-move" onClick={() => move([item], 'buy')} aria-label={`${t('shop.buyIt')}: ${item.name}`}>{t('shop.buyIt')}</button>
          )}
        </div>
      </li>
    );
  };

  const section = (title: string, items: DraftItem[]) => (
    <section className="list-column" aria-label={title}>
      <header className="list-column-head">
        <h2 className="list-column-name">{title}</h2>
        <span className="list-column-count">{items.length}</span>
      </header>
      <ul className="list-column-items">{items.map(row)}</ul>
    </section>
  );

  const pickingItem = picking ? draft.find((item) => item.key === picking) : undefined;

  return (
    <div className="lists-board shop-draft">
      <header className="lists-board-header">
        <button type="button" className="lists-board-back" onClick={onBack}><ArrowLeft size={18} /> {t('lists.allTab')}</button>
        <div className="lists-board-tools">
          {aiTaskEntityId && filePickerAvailable() && draft.length > 0 && (
            <label className={`lists-board-tool shop-photo${checking ? ' shop-photo--busy' : ''}`}>
              <Camera size={18} aria-hidden="true" /> {t(checking ? 'shop.checking' : 'shop.checkPhotos')}
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={checking}
                onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void readPhotos(files); }}
              />
            </label>
          )}
          {ready && willys && forWillys.length > 0 && (
            <button type="button" className="lists-board-tool" disabled={filling} onClick={() => { void fillWillys(); }}>
              <ShoppingCart size={18} aria-hidden="true" /> {filling ? t('willys.adding') : t('willys.add', { count: forWillys.length })}
            </button>
          )}
          {ready && buy.length > 0 && (
            <button type="button" className="lists-board-tool shop-done" disabled={saving} onClick={() => { void placeOrder(); }}>
              <Check size={18} aria-hidden="true" /> {confirming ? t('shop.confirm', { count: buy.length }) : t('shop.ordered')}
            </button>
          )}
        </div>
      </header>

      {saved && (
        <p className="shop-note" role="status">
          {t('shop.saved', { count: saved.order.items.length })}
          <button type="button" className="shop-note-button" onClick={() => { void undoOrder(); }}>{t('shop.undo')}</button>
        </p>
      )}
      {basket && (
        <p className="shop-note" role="status">
          {t('willys.inBasket', { count: basket.count, total: basket.total })}
          {basket.missing.length > 0 && ` ${t('willys.missing', { items: basket.missing.join(', ') })}`}
          {buy.length > forWillys.length && ` ${t('willys.noProduct', { count: buy.length - forWillys.length })}`}
          <a className="shop-note-button" href="https://www.willys.se" target="_blank" rel="noreferrer">{t('willys.open')}</a>
        </p>
      )}
      {basketError && <p className="shop-note" role="alert">{basketError}</p>}
      {ready && willys && buy.length > 0 && forWillys.length === 0 && <p className="shop-note">{t('willys.pickFirst')}</p>}
      {saveError && <p className="shop-note" role="alert">{t('shop.saveFailed')}</p>}
      {photoError && <p className="shop-note" role="alert">{photoError}</p>}
      {seen && !checking && (
        <p className="shop-note" role="status">
          {spotted.length > 0 ? t('shop.spotted', { count: spotted.length }) : t('shop.noneSpotted')}
          {spotted.length > 0 && <button type="button" className="shop-note-button" onClick={() => move(spotted, 'have')}>{t('shop.skipSpotted')}</button>}
        </p>
      )}

      {failed ? (
        <p className="lists-board-note" role="alert">{t('shop.listFailed')}</p>
      ) : !ready ? (
        <p className="lists-board-note">{t('grocery.loadingItems')}</p>
      ) : draft.length === 0 ? (
        <p className="lists-board-note">{t('shop.empty')}</p>
      ) : (
        <div className="shop-columns">
          {section(t('shop.buy'), buy)}
          <div className="shop-side">
            {maybe.length > 0 && section(t('shop.maybe'), maybe)}
            {have.length > 0 && section(t('shop.have'), have)}
          </div>
        </div>
      )}

      {pickingItem && (
        <ProductDialog
          item={pickingItem}
          ideas={productIdeas(pickingItem, live)}
          willys={willys}
          onPick={(product) => setProduct(pickingItem.key, product)}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}

function willysError(err: unknown, t: ReturnType<typeof useTranslation>['t']): string {
  const code = err instanceof BeaconActionError ? err.code : null;
  if (code === 'unreachable') return t('willys.unreachable');
  if (code === 'bad_login' || code === 'no_login') return t('willys.badLogin');
  return t('willys.failed');
}

function ProductDialog({ item, ideas, willys, onPick, onClose }: {
  item: DraftItem;
  ideas: ShopProduct[];
  /** Signed in, so Willys can be searched. */
  willys: boolean;
  onPick: (product: ShopProduct | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const typed = productFromInput(input);
  const [found, setFound] = useState<WillysProduct[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const search = useCallback(async (q: string) => {
    setSearching(true);
    setError('');
    try {
      setFound(await willysSearch(q));
    } catch (err) {
      setFound(null);
      setError(willysError(err, t));
    } finally {
      setSearching(false);
    }
  }, [t]);
  const first = item.sv ?? item.name;
  useEffect(() => { if (willys) void search(first); }, [willys, search, first]);
  // A link or a product number is the product itself; words are something to look for.
  const looking = willys && !error && !!typed && !typed.code;
  // Listed once, with its price when the search found it.
  const others = ideas.filter((idea) => !found?.some((product) => product.code === idea.code));
  return createPortal(
    <div className="recipe-dialog-backdrop" onClick={onClose}>
      <div className="recipe-dialog" role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.stopPropagation()}>
        <header className="recipe-dialog-head">
          <h2>{item.name}</h2>
          <button type="button" className="cook-icon-btn" onClick={onClose} aria-label={t('common.close')}><X size={20} /></button>
        </header>
        {others.length > 0 && (
          <ul className="shop-ideas">
            {others.map((product) => {
              const on = item.product !== undefined && (product.code ?? product.name) === (item.product.code ?? item.product.name);
              return (
                <li key={product.code ?? product.name}>
                  <button type="button" className={`shop-idea${on ? ' shop-idea--on' : ''}`} aria-pressed={on} onClick={() => onPick(product)}>
                    {product.name} {on && <Check size={18} aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <form className="recipe-dialog-body" onSubmit={(e) => { e.preventDefault(); if (looking) void search(input); else if (typed) onPick(typed); }}>
          <input className="recipe-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={item.product?.name ?? t('shop.productHint')} aria-label={t('shop.productHint')} />
          <div className="recipe-dialog-foot">
            {item.product && <button type="button" className="recipe-secondary" onClick={() => onPick(null)}>{t('common.remove')}</button>}
            <button type="submit" className="recipes-add" disabled={!typed || searching}>{t(looking ? 'willys.search' : 'common.save')}</button>
          </div>
        </form>
        {searching && <p className="shop-note">{t('willys.searching')}</p>}
        {error && <p className="shop-note" role="alert">{error}</p>}
        {!searching && found?.length === 0 && <p className="shop-note">{t('willys.nothing')}</p>}
        {!searching && found && found.length > 0 && (
          <ul className="shop-ideas shop-found">
            {found.map((product) => (
              <li key={product.code}>
                <button type="button" className={`shop-idea${product.code === item.product?.code ? ' shop-idea--on' : ''}`} disabled={product.out} onClick={() => onPick(productFromWillys(product))}>
                  {product.image ? <img src={product.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="shop-found-blank" />}
                  <span className="shop-found-name">{product.name}<small>{product.out ? t('willys.out') : product.detail}</small></span>
                  <span className="shop-found-price">{product.price}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>,
    document.body,
  );
}
