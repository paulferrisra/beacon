/**
 * Fork: how the dinner planner treats a recipe. Dinner or side, how often,
 * winter or summer, and the recipes that come with it when it's suggested.
 * Every tap saves straight away. A link is stored on the dinner, so on a
 * side Goes with lists (and changes) the dinners it is linked from.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Search, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { MAX_GOES_WITH, REPEAT_DAYS, SEASONS, type CookbookRecipe, type RepeatDays, type Season } from '../../recipes/model';
import { oftenText } from '../dinners/reason';

export type PlanPatch = Partial<Pick<CookbookRecipe, 'favourite' | 'every' | 'side' | 'season' | 'goesWith' | 'fromEmail'>>;

const SHOWN_MATCHES = 6;

/** Short label for the button that opens the dialog. */
export function planningLabel(recipe: CookbookRecipe, t: ReturnType<typeof useTranslation>['t']): string {
  if (recipe.side) return t('dinners.kindSide');
  const parts = [
    recipe.every ? oftenText(recipe.every, t) : '',
    recipe.season ? t(recipe.season === 'winter' ? 'dinners.winter' : 'dinners.summer') : '',
    recipe.goesWith?.length ? `+${recipe.goesWith.length}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : t('dinners.planning');
}

export function PlanningDialog({ recipe, recipes, onPlan, onPlanRecipe, onClose }: {
  recipe: CookbookRecipe;
  /** The whole cookbook, for Goes with. */
  recipes: CookbookRecipe[];
  onPlan: (patch: PlanPatch) => void;
  /** Change another recipe: a side's links are saved on the dinner. */
  onPlanRecipe?: (other: CookbookRecipe, patch: PlanPatch) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const isSide = recipe.side === true;
  const linked = isSide
    ? recipes.filter((r) => r.id !== recipe.id && r.goesWith?.includes(recipe.id))
    : (recipe.goesWith ?? []).map((id) => byId.get(id)).filter((r): r is CookbookRecipe => !!r);
  const linkedIds = new Set(linked.map((r) => r.id));
  const q = query.trim().toLowerCase();
  // A dinner looks for sides first; a side looks for dinners first.
  const matches = q
    ? recipes
      .filter((r) => r.id !== recipe.id && !linkedIds.has(r.id) && r.name.toLowerCase().includes(q))
      .filter((r) => !isSide || (r.goesWith?.length ?? 0) < MAX_GOES_WITH)
      .sort((a, b) => (isSide ? Number(!!a.side) - Number(!!b.side) : Number(!a.side) - Number(!b.side)) || a.name.localeCompare(b.name, 'sv'))
      .slice(0, SHOWN_MATCHES)
    : [];
  const full = !isSide && linked.length >= MAX_GOES_WITH;
  const canLink = !isSide || !!onPlanRecipe;

  const ids = (list: string[]) => (list.length ? list : undefined);
  const link = (other: CookbookRecipe) => {
    if (isSide) onPlanRecipe?.(other, { goesWith: [...(other.goesWith ?? []), recipe.id] });
    else onPlan({ goesWith: [...(recipe.goesWith ?? []), other.id] });
  };
  const unlink = (other: CookbookRecipe) => {
    if (isSide) onPlanRecipe?.(other, { goesWith: ids((other.goesWith ?? []).filter((id) => id !== recipe.id)) });
    else onPlan({ goesWith: ids((recipe.goesWith ?? []).filter((id) => id !== other.id)) });
  };

  const chip = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} type="button" className={`cook-chip ${on ? 'cook-chip--on' : ''}`} aria-pressed={on} onClick={onClick}>{label}</button>
  );

  return createPortal(
    <div className="recipe-dialog-backdrop" onClick={onClose}>
      <div className="recipe-dialog plan-dialog" role="dialog" aria-modal="true" aria-label={t('dinners.planning')} onClick={(e) => e.stopPropagation()}>
        <header className="recipe-dialog-head">
          <h2>{t('dinners.planning')}</h2>
          <button type="button" className="cook-icon-btn" onClick={onClose} aria-label={t('common.close')}><X size={20} /></button>
        </header>

        <section className="plan-group" aria-label={t('dinners.kind')}>
          <h3>{t('dinners.kind')}</h3>
          <div className="plan-chips">
            {chip(!recipe.side, t('dinners.kindMain'), () => onPlan({ side: undefined }))}
            {chip(recipe.side === true, t('dinners.kindSide'), () => onPlan({ side: true, every: undefined }))}
          </div>
        </section>

        {!recipe.side && (
          <>
            <section className="plan-group" aria-label={t('dinners.howOften')}>
              <h3>{t('dinners.howOften')}</h3>
              <div className="plan-chips">
                {([undefined, ...REPEAT_DAYS] as (RepeatDays | undefined)[]).map((every) => (
                  chip(recipe.every === every, oftenText(every, t), () => onPlan({ every }))
                ))}
              </div>
            </section>

            <section className="plan-group" aria-label={t('dinners.season')}>
              <h3>{t('dinners.season')}</h3>
              <div className="plan-chips">
                {([undefined, ...SEASONS] as (Season | undefined)[]).map((season) => (
                  chip(
                    recipe.season === season,
                    season ? t(season === 'winter' ? 'dinners.winter' : 'dinners.summer') : t('dinners.anyTime'),
                    () => onPlan({ season }),
                  )
                ))}
              </div>
            </section>
          </>
        )}

        {canLink && (
          <section className="plan-group" aria-label={t('dinners.goesWith')}>
            <h3>{t('dinners.goesWith')}</h3>
            {linked.length > 0 && (
              <div className="plan-chips">
                {linked.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="cook-chip cook-chip--on plan-linked"
                    onClick={() => unlink(r)}
                    aria-label={t('dinners.removeDish', { name: r.name })}
                  >
                    {r.name} <X size={16} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            {!full && (
              <label className="recipes-search plan-search">
                <Search size={18} aria-hidden="true" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('dinners.goesWithAdd')} aria-label={t('dinners.goesWithAdd')} />
              </label>
            )}
            {matches.length > 0 && (
              <ul className="plan-matches">
                {matches.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className="plan-match"
                      onClick={() => { link(r); setQuery(''); }}
                    >
                      <Plus size={18} aria-hidden="true" /> {r.name}
                      {r.side && <span className="plan-match-note">{t('dinners.kindSide')}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <footer className="recipe-dialog-foot">
          <button type="button" className="recipes-add" onClick={onClose}>{t('common.done')}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
