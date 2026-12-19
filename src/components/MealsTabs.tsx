import { useTranslation } from '../i18n';

export type MealsTab = 'week' | 'recipes';

/**
 * Fork: Meals and Recipes share one menu item. This switch takes the place of
 * the page title in both views.
 */
export function MealsTabs({ active, onChange }: { active: MealsTab; onChange: (tab: MealsTab) => void }) {
  const { t } = useTranslation();
  const tabs: Array<[MealsTab, string]> = [['week', t('meals.title')], ['recipes', t('recipes.title')]];
  return (
    <div className="meals-tabs" role="tablist" aria-label={t('nav.meals')}>
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          className={`meals-tab${active === id ? ' meals-tab--active' : ''}`}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
