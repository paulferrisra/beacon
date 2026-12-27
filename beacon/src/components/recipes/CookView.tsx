/**
 * Fork: a recipe laid out for cooking, after NYT Cooking's cook mode.
 * Ingredients on the left with tick-offs and serving scaling, steps on the
 * right in big type; tap a step to mark where you are: it moves to the top and
 * the ingredients it mentions are tinted. The screen stays on
 * (no dimming or screensaver) while it is open. Times in a step ("20 minutes")
 * are buttons: one tap starts a countdown in the shared timer.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AArrowDown, AArrowUp, AlarmClock, ArrowLeft, Check, Clock, Heart, Mail, Minus, Pencil, Plus, Repeat, ShoppingCart, Trash2, Users, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { formatMinutes, isHeading, type CookbookRecipe } from '../../recipes/model';
import { PlanningDialog, planningLabel, type PlanPatch } from './PlanningDialog';
import { scaleIngredient } from '../../recipes/scale';
import { matchStepIngredients } from '../../recipes/step-ingredients';
import { recipeImageUrl } from './image';
import { COOK_TEXT_SIZES, clampCookText, loadCookText, saveCookText } from './textSize';
import { findStepTimes } from '../../recipes/times';
import { formatTimerMs, remainingOf, sanitizeName } from '../../timer/model';
import { useOptionalTimers, type TimerStore } from '../../timer/TimerProvider';

function baseServings(servings?: string): number | null {
  const match = servings?.match(/\d+/);
  const n = match ? Number(match[0]) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100 ? n : null;
}

const MULTIPLIERS = [0.5, 1, 2, 3];

/**
 * Step text with each time as a button. A tap starts a timer named after the
 * recipe and step; while it runs, the button counts down instead of starting
 * a second one. When it rings, a tap on the button stops it.
 */
function StepText({ text, timerName, timers, onUse }: {
  text: string;
  timerName: (phrase: string, many: boolean) => string;
  timers: TimerStore | null;
  onUse: () => void;
}) {
  const { t } = useTranslation();
  const times = timers ? findStepTimes(text) : [];
  if (!timers || times.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  const seen = new Map<string, number>();
  times.forEach((time, n) => {
    if (time.index > at) parts.push(text.slice(at, time.index));
    // The same phrase twice in a step ("15 minutes … about 15 minutes longer") gets its own timer.
    const repeat = (seen.get(time.text) ?? 0) + 1;
    seen.set(time.text, repeat);
    const phrase = repeat > 1 ? `${time.text} (${repeat})` : time.text;
    const name = sanitizeName(timerName(phrase, times.length > 1));
    const live = timers.timers.find((timer) => timer.name === name && timer.durationMs === time.ms);
    const left = live ? remainingOf(live, timers.now) : 0;
    const status = live?.status === 'finished'
      ? t('recipes.timerDone')
      : live ? t('recipes.timerRunning', { time: formatTimerMs(left, 'up') }) : null;
    parts.push(
      <button
        key={n}
        type="button"
        className={`cook-time ${live ? `cook-time--${live.status}` : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onUse();
          if (!live) timers.startTimer(name, time.ms, { once: true });
          // Tapping a finished time stops its alarm; the next tap starts it again.
          else if (live.status === 'finished') timers.removeTimer(live.id);
        }}
        aria-label={status ? `${time.text}, ${status}` : t('recipes.startTimer', { time: time.text })}
      >
        <AlarmClock size={16} aria-hidden="true" className="cook-time-icon" />
        {time.text}
        {status && <span className="cook-time-left">{status}</span>}
      </button>,
    );
    at = time.index + time.text.length;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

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

export function CookView({ recipe, recipes = [], backLabel, onBack, onEdit, onDelete, onPlan, onPlanRecipe, onAddToList }: {
  recipe: CookbookRecipe;
  /** Fork: the whole cookbook, for Goes with. */
  recipes?: CookbookRecipe[];
  /** Where Back goes; Recipes by default. */
  backLabel?: string;
  onBack: () => void;
  /** Fork: save Favourite and the planning settings for the dinner planner. */
  onPlan?: (patch: PlanPatch) => void;
  /** Fork: change another recipe, for a side's Goes with. */
  onPlanRecipe?: (other: CookbookRecipe, patch: PlanPatch) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onAddToList: (lines: string[]) => Promise<number>;
}) {
  const { t } = useTranslation();
  const timers = useOptionalTimers();
  useWakeLock();
  const base = baseServings(recipe.servings);
  const [count, setCount] = useState(base ?? 1);
  const [multiplier, setMultiplier] = useState(1);
  const factor = base ? count / base : multiplier;
  const [ticked, setTicked] = useState<Set<number>>(() => new Set());
  const [current, setCurrent] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [planning, setPlanning] = useState(false);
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

  const stepIngredients = useMemo(
    () => matchStepIngredients(recipe.ingredients, recipe.steps),
    [recipe.ingredients, recipe.steps],
  );
  const needed = stepIngredients[current];

  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);
  const sideRef = useRef<HTMLElement>(null);
  const ingredientRefs = useRef<Array<HTMLLIElement | null>>([]);
  const selectStep = (index: number) => {
    setCurrent(index);
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const behavior = calm ? 'auto' : 'smooth';
    stepRefs.current[index]?.scrollIntoView?.({ block: 'start', behavior });
    // Bring this step's ingredients into view if any are off the pane. On a phone it doesn't scroll by itself.
    const side = sideRef.current;
    const rows = [...stepIngredients[index]].sort((a, b) => a - b)
      .flatMap((i) => ingredientRefs.current[i]?.getBoundingClientRect() ?? []);
    if (!side || rows.length === 0) return;
    const pane = side.getBoundingClientRect();
    if (rows[0].top < pane.top || rows[rows.length - 1].bottom > pane.bottom) {
      side.scrollTo?.({ top: side.scrollTop + rows[0].top - pane.top - 24, behavior });
    }
  };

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
  // Short, so the timer chip still shows the countdown after the name.
  const shortName = recipe.name.length > 24 ? `${recipe.name.slice(0, 23).trimEnd()}…` : recipe.name;
  const image = recipeImageUrl(recipe.image);

  return (
    <div className={`cook ${timers?.timers.some((timer) => timer.status === 'running') ? 'cook--timing' : ''}`} style={{ '--cook-text': `${COOK_TEXT_SIZES[textSize]}px` } as CSSProperties}>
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
              onClick={() => onPlan({ favourite: !recipe.favourite })}
              aria-pressed={recipe.favourite === true}
              aria-label={t('dinners.favourite')}
              title={t('dinners.favourite')}
            >
              <Heart size={20} fill={recipe.favourite ? 'currentColor' : 'none'} />
            </button>
          )}
          {onPlan && (
            <button
              type="button"
              className={`cook-often ${recipe.every || recipe.side || recipe.season || recipe.goesWith?.length ? 'cook-often--on' : ''}`}
              onClick={() => setPlanning(true)}
              title={t('dinners.planning')}
            >
              <Repeat size={18} aria-hidden="true" /> {planningLabel(recipe, t)}
            </button>
          )}
          {onPlan && planning && (
            <PlanningDialog recipe={recipe} recipes={recipes} onPlan={onPlan} onPlanRecipe={onPlanRecipe} onClose={() => setPlanning(false)} />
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
        <aside className="cook-side" ref={sideRef}>
          {image && <img className="cook-image" src={image} alt="" />}
          <h1 className="cook-title">{recipe.name}</h1>
          <p className="cook-meta">
            {recipe.totalMinutes ? <span><Clock size={16} /> {formatMinutes(recipe.totalMinutes)}</span> : null}
            {recipe.sourceName ? <span>{recipe.author ? `${recipe.author} · ` : ''}{recipe.sourceName}</span> : null}
          </p>
          {recipe.fromEmail && onPlan && (
            <div className="cook-new" role="status">
              <Mail size={18} aria-hidden="true" />
              <span>{t('recipes.newFromEmail', { name: recipe.fromEmail })}</span>
              <button type="button" className="cook-new-dismiss" onClick={() => onPlan({ fromEmail: undefined })} aria-label={t('emailImport.dismiss')} title={t('emailImport.dismiss')}>
                <X size={18} />
              </button>
            </div>
          )}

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
              <li key={i} ref={(el) => { ingredientRefs.current[i] = el; }}>
                <button type="button" className={`cook-ingredient ${ticked.has(i) ? 'cook-ingredient--done' : ''} ${needed?.has(i) ? 'cook-ingredient--needed' : ''}`} onClick={() => toggle(i)} aria-pressed={ticked.has(i)}>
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
                <li key={i} ref={(el) => { stepRefs.current[i] = el; }}>
                  {showSection && <h3 className="cook-section">{step.section}</h3>}
                  {/* A div, not a button: the times inside are buttons of their own. */}
                  <div className={`cook-step ${state}`} onClick={() => selectStep(i)}>
                    <button type="button" className="cook-step-label" onClick={(e) => { e.stopPropagation(); selectStep(i); }} aria-current={i === current ? 'step' : undefined}>
                      {t('recipes.step', { n: i + 1 })}
                    </button>
                    <span className="cook-step-text">
                      <StepText
                        text={step.text}
                        timers={timers}
                        onUse={() => selectStep(i)}
                        timerName={(phrase, many) => `${shortName} – ${t('recipes.step', { n: i + 1 }).toLowerCase()}${many ? ` · ${phrase}` : ''}`}
                      />
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
