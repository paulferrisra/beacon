/**
 * Fork: a recipe laid out for cooking, after NYT Cooking's cook mode.
 * Ingredients on the left with tick-offs and serving scaling, steps on the
 * right in big type; tap a step to mark where you are. The screen stays on
 * (no dimming or screensaver) while it is open.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { AArrowDown, AArrowUp, ArrowLeft, Check, Clock, Heart, Minus, Pencil, Plus, Repeat, ShoppingCart, Trash2, Users } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { oftenText } from '../dinners/reason';
import { REPEAT_DAYS, type RepeatDays, formatMinutes, isHeading, type CookbookRecipe } from '../../recipes/model';
import { scaleIngredient } from '../../recipes/scale';
import { recipeImageUrl } from './image';
import { COOK_TEXT_SIZES, clampCookText, loadCookText, saveCookText } from './textSize';

function baseServings(servings?: string): number | null {
  const match = servings?.match(/\d+/);
  const n = match ? Number(match[0]) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100 ? n : null;
}

const MULTIPLIERS = [0.5, 1, 2, 3];

function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };
    if (!nav.wakeLock) return undefined;
    let lock: Sentinel | null = null;
    let alive = true;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      nav.wakeLock!.request('screen').then((sentinel) => {
        if (alive) lock = sentinel; else void sentinel.release();
      }).catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', take);
      void lock?.release().catch(() => {});
    };
  }, []);
}

export function CookView({ recipe, backLabel, onBack, onEdit, onDelete, onPlan, onAddToList }: {
  recipe: CookbookRecipe;
  /** Where Back goes; Recipes by default. */
  backLabel?: string;
  onBack: () => void;
  /** Fork: save Favourite and How often for the dinner planner. */
  onPlan?: (patch: { favourite?: boolean; every?: RepeatDays }) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onAddToList: (lines: string[]) => Promise<number>;
}) {
  const { t } = useTranslation();
  useWakeLock();
  const base = baseServings(recipe.servings);
  const [count, setCount] = useState(base ?? 1);
  const [multiplier, setMultiplier] = useState(1);
  const factor = base ? count / base : multiplier;
  const [ticked, setTicked] = useState<Set<number>>(() => new Set());
  const [current, setCurrent] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [textSize, setTextSize] = useState(loadCookText);
  const changeText = (step: number) => {
    const next = clampCookText(textSize + step);
    setTextSize(next);
    saveCookText(next);
  };

  const lines = useMemo(
    () => recipe.ingredients.map((line) => (isHeading(line) ? line : scaleIngredient(line, factor))),
    [recipe.ingredients, factor],
  );

  const toggle = (index: number) => setTicked((prev) => {
    const next = new Set(prev);
    if (next.has(index)) next.delete(index); else next.add(index);
    return next;
  });

  const addToList = async () => {
    const wanted = lines.filter((line, i) => !isHeading(line) && !ticked.has(i));
    setAdded(await onAddToList(wanted).catch(() => 0));
  };

  let lastSection: string | undefined;
  const image = recipeImageUrl(recipe.image);

  return (
    <div className="cook" style={{ '--cook-text': `${COOK_TEXT_SIZES[textSize]}px` } as CSSProperties}>
      <header className="cook-bar">
        <button type="button" className="cook-bar-back" onClick={onBack}>
          <ArrowLeft size={22} /> {backLabel ?? t('recipes.back')}
        </button>
        <div className="cook-bar-actions">
          <div className="cook-text-size" role="group" aria-label={t('recipes.textSize')}>
            <button type="button" className="cook-icon-btn" onClick={() => changeText(-1)} disabled={textSize === 0} aria-label={t('recipes.textSmaller')} title={t('recipes.textSmaller')}>
              <AArrowDown size={22} />
            </button>
            <button type="button" className="cook-icon-btn" onClick={() => changeText(1)} disabled={textSize === COOK_TEXT_SIZES.length - 1} aria-label={t('recipes.textLarger')} title={t('recipes.textLarger')}>
              <AArrowUp size={22} />
            </button>
          </div>
          {onPlan && (
            <button
              type="button"
              className={`cook-icon-btn ${recipe.favourite ? 'cook-icon-btn--on' : ''}`}
              onClick={() => onPlan({ favourite: !recipe.favourite, every: recipe.every })}
              aria-pressed={recipe.favourite === true}
              aria-label={t('dinners.favourite')}
              title={t('dinners.favourite')}
            >
              <Heart size={20} fill={recipe.favourite ? 'currentColor' : 'none'} />
            </button>
          )}
          {onPlan && (
            <label className={`cook-often ${recipe.every ? 'cook-often--on' : ''}`} title={t('dinners.howOften')}>
              <Repeat size={18} aria-hidden="true" />
              <select
                value={recipe.every ?? ''}
                aria-label={t('dinners.howOften')}
                onChange={(e) => {
                  const every = Number(e.target.value) as RepeatDays;
                  onPlan({ favourite: recipe.favourite, every: REPEAT_DAYS.includes(every) ? every : undefined });
                }}
              >
                {([undefined, ...REPEAT_DAYS] as (RepeatDays | undefined)[]).map((every) => (
                  <option key={every ?? 0} value={every ?? ''}>{oftenText(every, t)}</option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="cook-icon-btn" onClick={addToList} aria-label={t('recipes.addToList')} title={t('recipes.addToList')}>
            {added == null ? <ShoppingCart size={20} /> : <Check size={20} />}
          </button>
          {onEdit && (
            <button type="button" className="cook-icon-btn" onClick={onEdit} aria-label={t('recipes.edit')} title={t('recipes.edit')}>
              <Pencil size={20} />
            </button>
          )}
          {onDelete && (confirmDelete ? (
            <button type="button" className="cook-danger" onClick={onDelete}>{t('recipes.deleteConfirm')}</button>
          ) : (
            <button type="button" className="cook-icon-btn" onClick={() => setConfirmDelete(true)} aria-label={t('recipes.delete')} title={t('recipes.delete')}>
              <Trash2 size={20} />
            </button>
          ))}
        </div>
      </header>
      {added != null && <p className="cook-toast" role="status">{t('recipes.addedToList', { count: added })}</p>}

      <div className="cook-body">
        <aside className="cook-side">
          {image && <img className="cook-image" src={image} alt="" />}
          <h1 className="cook-title">{recipe.name}</h1>
          <p className="cook-meta">
            {recipe.totalMinutes ? <span><Clock size={16} /> {formatMinutes(recipe.totalMinutes)}</span> : null}
            {recipe.sourceName ? <span>{recipe.author ? `${recipe.author} · ` : ''}{recipe.sourceName}</span> : null}
          </p>

          <div className="cook-servings">
            <Users size={18} />
            {base ? (
              <>
                <button type="button" className="cook-step-btn" onClick={() => setCount((n) => Math.max(1, n - 1))} aria-label={t('recipes.fewer')}><Minus size={18} /></button>
                <span className="cook-servings-count">{t('recipes.servingsFor', { n: count })}</span>
                <button type="button" className="cook-step-btn" onClick={() => setCount((n) => Math.min(base * 4, n + 1))} aria-label={t('recipes.more')}><Plus size={18} /></button>
              </>
            ) : (
              MULTIPLIERS.map((m) => (
                <button key={m} type="button" className={`cook-chip ${m === multiplier ? 'cook-chip--on' : ''}`} onClick={() => setMultiplier(m)}>
                  {m === 0.5 ? '½' : m}×
                </button>
              ))
            )}
          </div>

          <h2 className="cook-heading">{t('recipes.ingredients')}</h2>
          <ul className="cook-ingredients">
            {lines.map((line, i) => (isHeading(line) ? (
              <li key={i} className="cook-ingredient-heading">{line.replace(/:\s*$/, '')}</li>
            ) : (
              <li key={i}>
                <button type="button" className={`cook-ingredient ${ticked.has(i) ? 'cook-ingredient--done' : ''}`} onClick={() => toggle(i)} aria-pressed={ticked.has(i)}>
                  <span className="cook-tick" aria-hidden="true">{ticked.has(i) && <Check size={16} />}</span>
                  <span>{line}</span>
                </button>
              </li>
            )))}
          </ul>
        </aside>

        <section className="cook-steps" aria-label={t('recipes.steps')}>
          <h2 className="cook-heading">{t('recipes.steps')}</h2>
          <ol>
            {recipe.steps.map((step, i) => {
              const showSection = step.section && step.section !== lastSection;
              lastSection = step.section;
              const state = i === current ? 'cook-step--current' : i < current ? 'cook-step--done' : '';
              return (
                <li key={i}>
                  {showSection && <h3 className="cook-section">{step.section}</h3>}
                  <button type="button" className={`cook-step ${state}`} onClick={() => setCurrent(i)} aria-current={i === current ? 'step' : undefined}>
                    <span className="cook-step-label">{t('recipes.step', { n: i + 1 })}</span>
                    <span className="cook-step-text">{step.text}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
