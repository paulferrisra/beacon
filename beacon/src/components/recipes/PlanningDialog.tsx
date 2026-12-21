/**
 * Fork: how the dinner planner treats a recipe. Dinner or side, how often,
 * winter or summer, and the recipes that come with it when it's suggested.
 * Every tap saves straight away.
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

export function PlanningDialog({ recipe, recipes, onPlan, onClose }: {
  recipe: CookbookRecipe;
  /** The whole cookbook, for Goes with. */
  recipes: CookbookRecipe[];
  onPlan: (patch: PlanPatch) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const linked = (recipe.goesWith ?? []).map((id) => byId.get(id)).filter((r): r is CookbookRecipe => !!r);
  const q = query.trim().toLowerCase();
  // Sides first: they're what usually goes with a dinner.
  const matches = q
    ? recipes
      .filter((r) => r.id !== recipe.id && !recipe.goesWith?.includes(r.id) && r.name.toLowerCase().includes(q))
      .sort((a, b) => Number(!a.side) - Number(!b.side) || a.name.localeCompare(b.name, 'sv'))
      .slice(0, SHOWN_MATCHES)
    : [];
  const full = linked.length >= MAX_GOES_WITH;

  const setGoesWith = (ids: string[]) => onPlan({ goesWith: ids.length ? ids : undefined });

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

            <section className="plan-group" aria-label={t('dinners.goesWith')}>
              <h3>{t('dinners.goesWith')}</h3>
              {linked.length > 0 && (
                <div className="plan-chips">
                  {linked.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="cook-chip cook-chip--on plan-linked"
                      onClick={() => setGoesWith((recipe.goesWith ?? []).filter((id) => id !== r.id))}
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
                        onClick={() => { setGoesWith([...(recipe.goesWith ?? []), r.id]); setQuery(''); }}
                      >
                        <Plus size={18} aria-hidden="true" /> {r.name}
                        {r.side && <span className="plan-match-note">{t('dinners.kindSide')}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <footer className="recipe-dialog-foot">
          <button type="button" className="recipes-add" onClick={onClose}>{t('common.done')}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
