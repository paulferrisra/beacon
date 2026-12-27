/**
 * Fork: the dinner-only meal plan. Seven cards with photos; tap a planned
 * dinner to cook it, or Change to pick another. Empty days from today on
 * show a faded suggestion with its reason: Plan keeps it, the shuffle swaps it.
 * Drag a planned dinner onto another day to swap the two, or onto an empty
 * day to move it (press and hold first on a touch screen). While dragging,
 * a week bar appears: hold over Next week to flip the plan there (once per
 * drag; the bar then goes) and drop on a day, or let go on it to move the
 * dinner to the same weekday that week.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Clock, Plus, Shuffle, ShoppingCart, Sparkles, X } from 'lucide-react';
import { addIngredientsToGroceryList, appendToList, openListItems } from '../../api/grocery-write';
import { useTranslation } from '../../i18n';
import { formatMinutes, type CookbookRecipe } from '../../recipes/model';
import { useCookbook } from '../../recipes/useCookbook';
import { dinnerNeeds, missingFrom } from '../../shopping/draft';
import { dinnersToShop } from '../../shopping/dinners';
import { listText } from '../../shopping/parse';
import { currentStore, readShopping, updateShopping } from '../../shopping/store';
import type { BeaconRecipe, MealPlanEntry, MealType } from '../../types/meals';
import { CookView } from '../recipes/CookView';
import { recipeThumbUrl } from '../recipes/image';
import { allChoices, dayNumber, expandDinners, extrasOf, recentDinners, type DinnerChoice, type Dish } from './choices';
import { DinnerPicker } from './DinnerPicker';
import { suggestionText, withText } from './reason';
import { daysSinceLast, suggestFor, suggestWeek } from './suggest';

/** Kept, not made per card: each new one takes the kitchen frame several milliseconds. */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
function dayFormat(locale: string, style: 'long' | 'short'): Intl.DateTimeFormat {
  const key = `${locale}|${style}`;
  let made = dayFormats.get(key);
  if (!made) {
    made = new Intl.DateTimeFormat(locale, style === 'long'
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : { weekday: 'long' });
    dayFormats.set(key, made);
  }
  return made;
}

export function DinnerWeek({ dates, today, locale, entries, plannerRecipes, upsertMeal, deleteMeal, groceryListId, onCooking, onShiftWeek }: {
  dates: string[];
  today: string;
  locale: string;
  entries: MealPlanEntry[];
  plannerRecipes: BeaconRecipe[];
  upsertMeal: (entry: MealPlanEntry) => Promise<unknown> | void;
  deleteMeal: (target: { date: string; meal_type: MealType; id?: string }) => Promise<unknown> | void;
  groceryListId: string;
  onCooking?: (cooking: boolean) => void;
  /** Fork: show the week before (-1) or after (+1), for dragging across weeks. */
  onShiftWeek?: (weeks: number) => void;
}) {
  const { t } = useTranslation();
  const { recipes: cookbook, save } = useCookbook();
  const [picking, setPicking] = useState<string | null>(null);
  // Fork: true when the picker adds a dish to the day rather than changing it.
  const [addingDish, setAddingDish] = useState(false);
  const [cookingId, setCookingId] = useState<string | null>(null);
  const [skips, setSkips] = useState<Record<string, number>>({});
  const [shopNote, setShopNote] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    from: string; name: string; x: number; y: number; over: string | null;
    /** Week bar target under the pointer, and the bar's distance from the bottom. */
    shift: number | null; barBottom: number;
    /** One week flip per drag; the bar goes once it has flipped. */
    flipped: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  // The drag outlives a week change, so its handlers read the week shown now.
  const datesRef = useRef(dates);
  datesRef.current = dates;

  const choices = useMemo(() => allChoices(cookbook, plannerRecipes), [cookbook, plannerRecipes]);
  // Side dishes count as eaten too.
  const history = useMemo(() => expandDinners(entries), [entries]);
  const recent = useMemo(() => recentDinners(history, choices, today), [history, choices, today]);
  const since = useMemo(() => daysSinceLast(history, today), [history, today]);
  const byId = useMemo(() => new Map(cookbook.map((recipe) => [recipe.id, recipe])), [cookbook]);
  const choicesById = useMemo(() => new Map(choices.map((choice) => [choice.id, choice])), [choices]);

  const dinnerOn = (date: string) => entries.find((entry) => entry.date === date && entry.meal_type === 'Dinner');
  const emptyDays = dates.filter((date) => date >= today && !dinnerOn(date));
  const emptyKey = emptyDays.join(',');
  const suggestions = useMemo(
    () => suggestWeek(emptyKey ? emptyKey.split(',') : [], { choices, entries: history, weekDates: dates }, skips),
    [emptyKey, choices, history, dates, skips],
  );

  const cooking = cookingId ? byId.get(cookingId) ?? null : null;
  useEffect(() => {
    onCooking?.(cooking != null);
    return () => onCooking?.(false);
  }, [cooking, onCooking]);

  if (cooking) {
    return (
      <CookView
        key={cooking.id}
        recipe={cooking}
        recipes={cookbook}
        backLabel={t('meals.title')}
        onBack={() => setCookingId(null)}
        onPlan={(patch) => { void save({ ...cooking, ...patch } as CookbookRecipe); }}
        onPlanRecipe={(other, patch) => { void save({ ...other, ...patch }); }}
        onAddToList={(lines) => addIngredientsToGroceryList(lines, groceryListId)}
      />
    );
  }

  const dayLabel = (date: string, style: 'long' | 'short') => {
    const [y, m, d] = date.split('-').map(Number);
    return dayFormat(locale, style).format(new Date(y, m - 1, d));
  };

  const pick = (date: string, choice: DinnerChoice) => {
    const existing = dinnerOn(date);
    if (addingDish && existing) {
      const extras = [...extrasOf(existing), { name: choice.name, recipe_id: choice.id || null }];
      void upsertMeal({ ...existing, extras } as MealPlanEntry);
      setPicking(null);
      setAddingDish(false);
      return;
    }
    // Fork: a recipe brings the ones it goes with, on top of any extras already there.
    const extras = extrasOf(existing);
    for (const id of choice.side ? [] : choice.goesWith ?? []) {
      const dish = choicesById.get(id);
      if (dish && id !== choice.id && !extras.some((d) => d.recipe_id === id)) extras.push({ name: dish.name, recipe_id: id });
    }
    void upsertMeal({
      ...(existing ?? {}),
      date,
      meal_type: 'Dinner',
      name: choice.name,
      recipe_id: choice.id || null,
      ...(extras.length ? { extras } : {}),
    } as MealPlanEntry);
    setPicking(null);
  };

  const removeExtra = (date: string, index: number) => {
    const existing = dinnerOn(date);
    if (!existing) return;
    const extras = extrasOf(existing).filter((_, i) => i !== index);
    void upsertMeal({ ...existing, extras: extras.length ? extras : null } as MealPlanEntry);
  };

  const openDish = (date: string, dish: Dish) => {
    const recipe = dish.recipe_id ? byId.get(dish.recipe_id) : undefined;
    if (recipe) setCookingId(recipe.id); else setPicking(date);
  };

  const pickingEntry = picking ? dinnerOn(picking) : undefined;

  // Swap two planned dinners, or move one to an empty day.
  const moveDinner = (from: string, to: string) => {
    const a = dinnerOn(from);
    if (!a || from === to) return;
    const b = dinnerOn(to);
    const dish = (e: MealPlanEntry) => {
      const extras = extrasOf(e);
      return { name: e.name, recipe_id: e.recipe_id ?? null, notes: e.notes ?? null, extras: extras.length ? extras : null };
    };
    void upsertMeal({ ...(b ?? {}), date: to, meal_type: 'Dinner', ...dish(a) } as MealPlanEntry);
    if (b) void upsertMeal({ ...a, date: from, meal_type: 'Dinner', ...dish(b) } as MealPlanEntry);
    else void deleteMeal({ date: from, meal_type: 'Dinner', id: a.id });
  };

  /** Fork: `onDrop` plans a suggestion on the day it's dropped on, instead of moving a planned dinner. */
  const startDrag = (date: string, name: string, onDrop?: (target: string) => void) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    const touch = e.pointerType !== 'mouse';
    let active = false;
    // Scroll the list when dragging near the top or bottom edge (phones).
    const scroller = scrollParent(e.currentTarget as HTMLElement);
    let edgeSpeed = 0;
    let frame = 0;
    let last = { x: start.x, y: start.y };
    let shift: number | null = null;
    let shiftSince = 0;
    let flipped = false;
    const tick = (time: number) => {
      if (edgeSpeed !== 0) {
        scroller.scrollBy(0, edgeSpeed);
        setDrag((d) => d && { ...d, over: overAt(last.x, last.y) });
      }
      // Held over the week bar long enough: flip the week once, then the bar goes.
      if (shift !== null && !flipped && onShiftWeek && time - shiftSince >= WEEK_FLIP_MS) {
        onShiftWeek(shift);
        flipped = true;
        shift = null;
        setDrag((d) => d && { ...d, flipped: true, shift: null });
      }
      frame = requestAnimationFrame(tick);
    };
    const shiftAt = (x: number, y: number): number | null => {
      for (const el of document.elementsFromPoint(x, y)) {
        const bar = (el as HTMLElement).closest?.('[data-week-shift]') as HTMLElement | null;
        if (bar) return Number(bar.dataset.weekShift);
      }
      return null;
    };
    // The same weekday as `from`, in the week shown now, moved by n weeks.
    const sameWeekday = (n: number) => {
      const first = dayNumber(datesRef.current[0]);
      const offset = (((dayNumber(date) - first) % 7) + 7) % 7;
      return dateKey(first + offset + n * 7);
    };
    // Look through overlays (the music bar, voice buttons) to the day below.
    const overAt = (x: number, y: number) => {
      for (const el of document.elementsFromPoint(x, y)) {
        const day = (el as HTMLElement).closest?.('[data-dinner-date]') as HTMLElement | null;
        if (day) return day.dataset.dinnerDate ?? null;
      }
      return null;
    };
    // Where the plan stops being visible: above the music bar and tab bar.
    const area = scroller instanceof HTMLElement && scroller !== document.documentElement
      ? scroller
      : (e.currentTarget as HTMLElement).closest('.dinner-week')?.parentElement ?? null;
    const areaBottom = Math.min(window.innerHeight, area?.getBoundingClientRect().bottom ?? window.innerHeight);
    let visibleBottom = areaBottom;
    for (let y = areaBottom - 1; y > window.innerHeight / 2; y -= 8) {
      const top = document.elementFromPoint(start.x, y);
      if (top && area?.contains(top)) { visibleBottom = y; break; }
    }
    const begin = (x: number, y: number) => {
      active = true;
      setDrag({ from: date, name, x, y, over: date, shift: null, barBottom: window.innerHeight - visibleBottom + 12, flipped: false });
      frame = requestAnimationFrame(tick);
      if (touch) navigator.vibrate?.(10);
    };
    // Touch: hold still for a moment first, so a swipe still scrolls.
    const timer = touch ? window.setTimeout(() => begin(start.x, start.y), 350) : 0;
    const move = (ev: PointerEvent) => {
      if (!active) {
        const far = Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8;
        if (!far) return;
        if (touch) { stop(); return; }
        begin(ev.clientX, ev.clientY);
      }
      last = { x: ev.clientX, y: ev.clientY };
      const nowShift = onShiftWeek && !flipped ? shiftAt(ev.clientX, ev.clientY) : null;
      if (nowShift !== shift) { shift = nowShift; shiftSince = performance.now(); }
      // Scroll near the edges, but not while over the week bar.
      const edge = 70;
      const bottom = visibleBottom - (onShiftWeek && !flipped ? WEEK_BAR_PX + 12 : 0);
      edgeSpeed = shift !== null ? 0 : ev.clientY < edge ? -12 : ev.clientY > bottom - edge ? 12 : 0;
      setDrag((d) => d && { ...d, x: ev.clientX, y: ev.clientY, shift, over: shift !== null ? null : overAt(ev.clientX, ev.clientY) });
    };
    const holdScroll = (ev: TouchEvent) => { if (active) ev.preventDefault(); };
    const up = (ev: PointerEvent) => {
      const dropShift = active && onShiftWeek && !flipped ? shiftAt(ev.clientX, ev.clientY) : null;
      const target = !active ? null : dropShift !== null ? sameWeekday(dropShift) : overAt(ev.clientX, ev.clientY);
      if (active) {
        suppressClick.current = true;
        window.setTimeout(() => { suppressClick.current = false; }, 300);
      }
      stop();
      if (target && target !== date) {
        if (onDrop) onDrop(target); else moveDinner(date, target);
      }
      // Let go on the bar: show the week it went to.
      if (dropShift !== null && onShiftWeek) onShiftWeek(dropShift);
    };
    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('touchmove', holdScroll);
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('touchmove', holdScroll, { passive: false });
  };
  const fillable = Object.entries(suggestions);

  const fillWeek = () => {
    for (const [date, day] of fillable) pick(date, day.suggestion.choice);
  };

  // Phase 3: everything the rest of this week's planned recipes need, added up
  // across recipes, less what the list already has.
  const shopWeek = async () => {
    const dinners = dinnersToShop(entries.filter((entry) => dates.includes(entry.date) && entry.date >= today), choices);
    const needs = dinnerNeeds(dinners);
    if (needs.length === 0) { setShopNote(t('dinners.shopNone')); return; }
    try {
      const shopped = currentStore(await readShopping(), today).shoppedDays;
      const others = entries.filter((entry) => shopped.includes(entry.date) && !dates.includes(entry.date));
      const missing = missingFrom(
        needs,
        (await openListItems(groceryListId)).map((item) => item.summary),
        dinnerNeeds(dinnersToShop(others, choices)),
      );
      await appendToList(groceryListId, missing.map(listText));
      if (missing.length > 0) {
        await updateShopping((stored) => {
          const store = currentStore(stored, today);
          return {
            ...store,
            fromDinners: { ...store.fromDinners, ...Object.fromEntries(missing.map((line) => [line.key, today])) },
            shoppedDays: [...new Set([...store.shoppedDays, ...dinners.map((dinner) => dinner.date)])],
          };
        });
      }
      setShopNote(missing.length === 0
        ? t('dinners.shopAlready')
        : t('dinners.shopped', { count: missing.length, n: new Set(dinners.map((d) => d.date)).size }));
    } catch {
      setShopNote(t('dinners.shopFailed'));
    }
  };

  return (
    <>
      <div className="dinner-week-tools">
        {fillable.length > 1 && (
          <button type="button" className="recipe-secondary dinner-tool" onClick={fillWeek}>
            <Sparkles size={18} /> {t('dinners.fill')}
          </button>
        )}
        <button type="button" className="recipe-secondary dinner-tool" onClick={() => { void shopWeek(); }}>
          <ShoppingCart size={18} /> {t('dinners.shop')}
        </button>
        {shopNote && <span className="dinner-week-note" role="status">{shopNote}</span>}
      </div>
      <ol className="dinner-week">
        {dates.map((date) => {
          const entry = dinnerOn(date);
          const recipe = entry && typeof entry.recipe_id === 'string' ? byId.get(entry.recipe_id) : undefined;
          const isToday = date === today;
          const day = dayLabel(date, 'short');
          return (
            <li
              key={date}
              data-dinner-date={date}
              className={`dinner-card ${isToday ? 'dinner-card--today' : ''} ${entry ? '' : suggestions[date] ? 'dinner-card--suggested' : 'dinner-card--empty'}${drag?.from === date ? ' dinner-card--dragging' : ''}${drag && drag.over === date && drag.from !== date ? ' dinner-card--drop' : ''}`}
            >
              <div className="dinner-card-day">
                <span>{isToday ? t('common.today') : day}</span>
                <span className="dinner-card-date">{date.slice(8).replace(/^0/, '')}</span>
              </div>
              {entry ? (
                <>
                  <button
                    type="button"
                    className="dinner-card-main dinner-card-main--draggable"
                    onPointerDown={startDrag(date, entry.name)}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={() => {
                      if (suppressClick.current) return;
                      if (recipe) setCookingId(recipe.id); else setPicking(date);
                    }}
                    aria-label={`${dayLabel(date, 'long')}: ${entry.name}`}
                  >
                    {recipe?.image ? (
                      <img className="dinner-card-image" src={recipeThumbUrl(recipe.image)} alt="" loading="lazy" decoding="async" draggable={false} />
                    ) : (
                      <span className="dinner-card-image dinner-card-image--blank" aria-hidden="true">{entry.name.slice(0, 1)}</span>
                    )}
                    <span className="dinner-card-name">{entry.name}</span>
                    {recipe?.totalMinutes ? (
                      <span className="dinner-card-meta"><Clock size={14} /> {formatMinutes(recipe.totalMinutes)}</span>
                    ) : null}
                  </button>
                  {extrasOf(entry).length > 0 && (
                    <ul className="dinner-card-extras">
                      {extrasOf(entry).map((d, i) => (
                        <li key={`${i}-${d.name}`}>
                          <button type="button" className="dinner-card-extra" onClick={() => openDish(date, d)}>
                            <Plus size={14} aria-hidden="true" /> {d.name}
                          </button>
                          <button
                            type="button"
                            className="dinner-card-extra-remove"
                            onClick={() => removeExtra(date, i)}
                            aria-label={t('dinners.removeDish', { name: d.name })}
                          >
                            <X size={14} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="dinner-card-actions">
                    <button type="button" className="dinner-card-change" onClick={() => setPicking(date)} aria-label={`${t('dinners.change')} ${dayLabel(date, 'long')}`}>
                      <ArrowLeftRight size={16} /> {t('dinners.change')}
                    </button>
                    <button
                      type="button"
                      className="dinner-card-change"
                      onClick={() => { setAddingDish(true); setPicking(date); }}
                      aria-label={`${t('dinners.addDish')} ${dayLabel(date, 'long')}`}
                    >
                      <Plus size={16} /> {t('dinners.addDish')}
                    </button>
                  </div>
                </>
              ) : suggestions[date] ? (
                <SuggestedCard
                  choice={suggestions[date].suggestion.choice}
                  reason={suggestionText(suggestions[date].suggestion, t, today, locale)}
                  withDishes={withText(suggestions[date].suggestion.extras.map((c) => c.name), t)}
                  canSwap={suggestions[date].total > 1}
                  label={dayLabel(date, 'long')}
                  onOpen={() => { if (!suppressClick.current) setPicking(date); }}
                  onAccept={() => pick(date, suggestions[date].suggestion.choice)}
                  onDragStart={startDrag(date, suggestions[date].suggestion.choice.name, (target) => pick(target, suggestions[date].suggestion.choice))}
                  onSwap={() => setSkips((prev) => ({ ...prev, [date]: (prev[date] ?? 0) + 1 }))}
                />
              ) : (
                <button type="button" className="dinner-card-add" onClick={() => setPicking(date)} aria-label={`${t('dinners.add')} ${dayLabel(date, 'long')}`}>
                  <Plus size={28} />
                  <span>{t('dinners.add')}</span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {/* On <body>: above the music bar, which sits outside the main area's layer. */}
      {drag && onShiftWeek && !drag.flipped && createPortal(
        <div className="dinner-week-bar" style={{ bottom: drag.barBottom }} aria-hidden="true">
          {[-1, 1].map((n) => (
            <div
              key={n}
              data-week-shift={n}
              className={`dinner-week-bar-target ${drag.shift === n ? 'dinner-week-bar-target--armed' : ''}`}
            >
              {n < 0 ? <ChevronLeft size={20} /> : null}
              {t(n < 0 ? 'meals.previousWeek' : 'meals.nextWeek')}
              {n > 0 ? <ChevronRight size={20} /> : null}
            </div>
          ))}
        </div>,
        document.body,
      )}
      {drag && drag.over !== drag.from && createPortal(
        <div className="dinner-drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">{drag.name}</div>,
        document.body,
      )}

      {picking && (
        <DinnerPicker
          title={dayLabel(picking, 'long')}
          choices={choices}
          recent={recent}
          since={since}
          today={today}
          locale={locale}
          suggested={pickingEntry ? [] : suggestFor(picking, { choices, entries: history, weekDates: dates }).slice(0, 3)}
          current={addingDish ? undefined : pickingEntry?.name}
          onPick={(choice) => pick(picking, choice)}
          onRemove={pickingEntry && !addingDish ? () => { void deleteMeal({ date: picking, meal_type: 'Dinner', id: pickingEntry.id }); setPicking(null); } : undefined}
          onClose={() => { setPicking(null); setAddingDish(false); }}
        />
      )}
    </>
  );
}

function SuggestedCard({ choice, reason, withDishes, canSwap, label, onOpen, onAccept, onSwap, onDragStart }: {
  choice: DinnerChoice;
  reason: string;
  /** "With Naan, Raita", or ''. */
  withDishes: string;
  canSwap: boolean;
  label: string;
  onOpen: () => void;
  onAccept: () => void;
  onSwap: () => void;
  /** Fork: drag a suggestion to another day to plan it there. */
  onDragStart?: (e: React.PointerEvent) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <button
        type="button"
        className="dinner-card-main dinner-card-main--suggested dinner-card-main--draggable"
        onClick={onOpen}
        onPointerDown={onDragStart}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`${label}: ${t('dinners.suggested')} ${choice.name}`}
      >
        {/* Fork: a labelled, dashed "Idea" card instead of a faded one. */}
        <span className="dinner-card-idea"><Sparkles size={14} /> {t('dinners.idea')}</span>
        {choice.image ? (
          <img className="dinner-card-image" src={recipeThumbUrl(choice.image)} alt="" loading="lazy" decoding="async" draggable={false} />
        ) : (
          <span className="dinner-card-image dinner-card-image--blank" aria-hidden="true">{choice.name.slice(0, 1)}</span>
        )}
        <span className="dinner-card-name">{choice.name}</span>
        {withDishes && <span className="dinner-card-with">{withDishes}</span>}
        <span className="dinner-card-meta dinner-card-reason">{reason}</span>
      </button>
      <div className="dinner-card-suggest">
        <button type="button" className="dinner-card-accept" onClick={onAccept} aria-label={`${t('dinners.accept')}: ${choice.name}, ${label}`}>
          <Check size={18} /> {t('dinners.accept')}
        </button>
        {canSwap && (
          <button type="button" className="dinner-card-swap" onClick={onSwap} aria-label={`${t('dinners.swap')}, ${label}`} title={t('dinners.swap')}>
            <Shuffle size={18} />
          </button>
        )}
      </div>
    </>
  );
}

function scrollParent(el: HTMLElement): HTMLElement | Element {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

const WEEK_FLIP_MS = 600;
const WEEK_BAR_PX = 56;

/** Day number (days since 1970-01-01, UTC) back to YYYY-MM-DD. */
function dateKey(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}
