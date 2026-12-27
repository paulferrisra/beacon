/**
 * Fork: the family cookbook. A grid of recipes to sort and filter, an import dialog (link,
 * pasted text or photo) and the cook view.
 */
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import type React from 'react';
import { createPortal } from 'react-dom';
import { Camera, ChevronDown, Clock, Heart, Link2, PenLine, Plus, Search, Type, X } from 'lucide-react';
import type { HomeAssistantClient } from '../../api/homeassistant';
import { localDayKey } from '../../api/date-keys';
import { addIngredientsToGroceryList } from '../../api/grocery-write';
import { useAfterPaint } from '../../hooks/useAfterPaint';
import { useMealPlans } from '../../hooks/useMealPlans';
import { useTranslation } from '../../i18n';
import { beaconMediaFilename, importFileKind, MAX_IMPORT_BYTES } from '../../import/files';
import { heicToJpeg } from '../../import/heic';
import { readRecipePhoto } from '../../recipes/ai-read';
import { browseRecipes, isFiltered, NO_FILTERS, RECIPE_SORTS, TIME_LIMITS, type RecipeFilters, type RecipeSort } from '../../recipes/browse';
import { createRecipeId, formatMinutes, normalizeRecipe, SEASONS, type CookbookRecipe } from '../../recipes/model';
import { parseRecipeText } from '../../recipes/text-parse';
import { importFromLink, useCookbook } from '../../recipes/useCookbook';
import { expandDinners } from '../dinners/choices';
import { agoText } from '../dinners/reason';
import { daysSinceLast } from '../dinners/suggest';
import { CookView } from './CookView';
import { recipeThumbUrl } from './image';

interface RecipesViewProps {
  getClient: () => HomeAssistantClient | null;
  aiTaskEntityId: string;
  groceryListId: string;
  /** True while a recipe is open, so the app can keep the screen on. */
  onCooking?: (cooking: boolean) => void;
  /** Fork: the Meals | Recipes switch, shown in place of the title. */
  tabs?: React.ReactNode;
}

type Source = 'link' | 'text' | 'photo';

export function RecipesView({ getClient, aiTaskEntityId, groceryListId, onCooking, tabs }: RecipesViewProps) {
  const { t } = useTranslation();
  const { recipes, save, remove } = useCookbook();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [draft, setDraft] = useState<CookbookRecipe | null>(null);

  const { entries } = useMealPlans();
  const [sort, setSort] = useState<RecipeSort>('added');
  const [filters, setFilters] = useState<RecipeFilters>(NO_FILTERS);
  const today = localDayKey();
  const since = useMemo(() => daysSinceLast(expandDinners(entries), today), [entries, today]);
  // The filter button changes at once; the grid follows.
  const gridFilters = useAfterPaint(filters);
  const gridSort = useAfterPaint(sort);
  const shown = useMemo(
    () => browseRecipes(recipes, { query, filters: gridFilters, sort: gridSort, since }),
    [recipes, query, gridFilters, gridSort, since],
  );

  const open = recipes.find((r) => r.id === openId) ?? null;
  const cooking = open != null;
  useEffect(() => {
    onCooking?.(cooking);
    return () => onCooking?.(false);
  }, [cooking, onCooking]);

  if (open && !draft) {
    return (
      <CookView
        key={open.id}
        recipe={open}
        recipes={recipes}
        onBack={() => setOpenId(null)}
        onEdit={() => setDraft(open)}
        onDelete={() => { void remove(open); setOpenId(null); }}
        onPlan={(patch) => { void save({ ...open, ...patch }); }}
        onPlanRecipe={(other, patch) => { void save({ ...other, ...patch }); }}
        onAddToList={(lines) => addIngredientsToGroceryList(lines, groceryListId)}
      />
    );
  }

  return (
    <section className="recipes">
      <header className="recipes-head">
        {tabs ?? <h1 className="recipes-title">{t('recipes.title')}</h1>}
        <label className="recipes-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('recipes.search')} aria-label={t('recipes.search')} />
        </label>
        <button type="button" className="recipes-add" onClick={() => setImporting(true)}>
          <Plus size={20} /> {t('recipes.add')}
        </button>
      </header>

      {recipes.length > 0 && <BrowseBar sort={sort} onSort={setSort} filters={filters} onFilters={setFilters} />}

      {shown.length === 0 ? (
        <p className="recipes-empty">{recipes.length === 0 ? t('recipes.empty') : t('recipes.noMatch')}</p>
      ) : (
        <RecipeGrid recipes={shown} sort={gridSort} since={since} onOpen={setOpenId} />
      )}

      {importing && (
        <ImportDialog
          getClient={getClient}
          aiTaskEntityId={aiTaskEntityId}
          onClose={() => setImporting(false)}
          onDraft={(recipe) => { setImporting(false); setDraft(recipe); }}
        />
      )}
      {draft && (
        <RecipeEditor
          draft={draft}
          onCancel={() => setDraft(null)}
          onSave={async (recipe) => {
            const saved = await save(recipe);
            setDraft(null);
            if (saved) setOpenId(saved.id);
          }}
        />
      )}
    </section>
  );
}

/** Memoised, and photos decode off the frame, so a slow tablet can show the tap first. */
const RecipeGrid = memo(function RecipeGrid({ recipes, sort, since, onOpen }: {
  recipes: CookbookRecipe[];
  sort: RecipeSort;
  since: Map<string, number>;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="recipes-grid">
      {recipes.map((recipe) => (
        <li key={recipe.id}>
          <button type="button" className="recipe-card" onClick={() => onOpen(recipe.id)}>
            {recipe.fromEmail && <span className="recipe-card-new">{t('recipes.new')}</span>}
            {recipe.image ? (
              <img className="recipe-card-image" src={recipeThumbUrl(recipe.image)} alt="" loading="lazy" decoding="async" />
            ) : (
              <span className="recipe-card-image recipe-card-image--blank" aria-hidden="true">{recipe.name.slice(0, 1)}</span>
            )}
            <span className="recipe-card-name">
              {recipe.name}
              {recipe.favourite && <Heart size={15} className="dinner-choice-heart" aria-label={t('dinners.favourite')} fill="currentColor" />}
            </span>
            {recipe.totalMinutes ? (
              <span className="recipe-card-meta"><Clock size={14} /> {formatMinutes(recipe.totalMinutes)}</span>
            ) : null}
            {(sort === 'oldest' || sort === 'recent') && (
              <span className="recipe-card-meta">
                {since.has(recipe.id) ? t('dinners.lastHad', { when: agoText(since.get(recipe.id)!, t) }) : t('dinners.notYet')}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
});

function BrowseBar({ sort, onSort, filters, onFilters }: {
  sort: RecipeSort;
  onSort: (sort: RecipeSort) => void;
  filters: RecipeFilters;
  onFilters: (filters: RecipeFilters) => void;
}) {
  const { t } = useTranslation();
  const chip = (key: string, label: string, on: boolean, next: Partial<RecipeFilters>) => (
    <button key={key} type="button" className={`cook-chip ${on ? 'cook-chip--on' : ''}`} aria-pressed={on} onClick={() => onFilters({ ...filters, ...next })}>
      {label}
    </button>
  );
  return (
    <div className="recipes-browse">
      <span className="recipes-sort">
        <select value={sort} onChange={(e) => onSort(e.target.value as RecipeSort)} aria-label={t('recipes.sort')}>
          {RECIPE_SORTS.map((id) => <option key={id} value={id}>{t(`recipes.sort.${id}`)}</option>)}
        </select>
        <ChevronDown size={18} aria-hidden="true" />
      </span>
      <div className="recipes-filters" role="group" aria-label={t('recipes.filter')}>
        {TIME_LIMITS.map((n) => chip(`t${n}`, t('recipes.upTo', { n }), filters.minutes === n, { minutes: filters.minutes === n ? null : n }))}
        {SEASONS.map((season) => {
          const on = filters.seasons.includes(season);
          return chip(season, t(season === 'winter' ? 'dinners.winter' : 'dinners.summer'), on, {
            seasons: on ? filters.seasons.filter((s) => s !== season) : [...filters.seasons, season],
          });
        })}
        {chip('favourite', t('dinners.favourites'), filters.favourite, { favourite: !filters.favourite })}
        {chip('regular', t('dinners.regulars'), filters.regular, { regular: !filters.regular })}
        {chip('notHad', t('dinners.notYet'), filters.notHad, { notHad: !filters.notHad })}
        {chip('side', t('recipes.sides'), filters.side, { side: !filters.side })}
        {isFiltered(filters) && (
          <button type="button" className="recipes-clear" onClick={() => onFilters(NO_FILTERS)}>
            <X size={16} aria-hidden="true" /> {t('recipes.clearFilters')}
          </button>
        )}
      </div>
    </div>
  );
}

function blankRecipe(): CookbookRecipe {
  return { id: createRecipeId(), name: '', ingredients: [], steps: [], addedAt: new Date().toISOString() };
}

function ImportDialog({ getClient, aiTaskEntityId, onClose, onDraft }: {
  getClient: () => HomeAssistantClient | null;
  aiTaskEntityId: string;
  onClose: () => void;
  onDraft: (recipe: CookbookRecipe) => void;
}) {
  const { t } = useTranslation();
  const [source, setSource] = useState<Source>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const fromLink = async () => {
    setBusy(true);
    setError('');
    try {
      onDraft(await importFromLink(url.trim(), createRecipeId()));
    } catch (err) {
      const code = err instanceof Error ? err.message : 'fetch_failed';
      setError(t(`recipes.err.${code}` as 'recipes.err.fetch_failed') || t('recipes.err.fetch_failed'));
    } finally {
      setBusy(false);
    }
  };

  const fromText = () => {
    const parsed = parseRecipeText(text);
    if (!parsed) {
      setError(t('recipes.err.text'));
      return;
    }
    const recipe = normalizeRecipe({ ...parsed, id: createRecipeId() });
    if (recipe) onDraft(recipe);
  };

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    const kind = importFileKind(file);
    if (kind !== 'jpeg' && kind !== 'png' && kind !== 'heic') {
      setError(t('recipes.err.photo'));
      return;
    }
    setBusy(true);
    try {
      const blob = kind === 'heic' ? await heicToJpeg(file) : file;
      if (blob.size > MAX_IMPORT_BYTES) throw new Error('too_large');
      const mime = kind === 'png' ? 'image/png' : 'image/jpeg';
      onDraft(await readRecipePhoto(getClient, aiTaskEntityId, { blob, mime, filename: beaconMediaFilename(kind === 'png' ? 'png' : 'jpg') }));
    } catch {
      setError(t('recipes.err.photo'));
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: Source; icon: ReactNode; label: string }> = [
    { id: 'link', icon: <Link2 size={18} />, label: t('recipes.fromLink') },
    { id: 'text', icon: <Type size={18} />, label: t('recipes.fromText') },
    { id: 'photo', icon: <Camera size={18} />, label: t('recipes.fromPhoto') },
  ];

  return createPortal(
    <div className="recipe-dialog-backdrop" onClick={onClose}>
      <div className="recipe-dialog" role="dialog" aria-modal="true" aria-label={t('recipes.add')} onClick={(e) => e.stopPropagation()}>
        <header className="recipe-dialog-head">
          <h2>{t('recipes.add')}</h2>
          <button type="button" className="cook-icon-btn" onClick={onClose} aria-label={t('recipes.cancel')}><X size={20} /></button>
        </header>
        <div className="recipe-tabs" role="tablist">
          {tabs.map((tab) => (
            <button key={tab.id} type="button" role="tab" aria-selected={source === tab.id} className={`recipe-tab ${source === tab.id ? 'recipe-tab--on' : ''}`} onClick={() => { setSource(tab.id); setError(''); }}>
              {tab.icon} {tab.label}
            </button>
          ))}
          <button type="button" className="recipe-tab" onClick={() => onDraft(blankRecipe())}>
            <PenLine size={18} /> {t('recipes.write')}
          </button>
        </div>

        {source === 'link' && (
          <form className="recipe-dialog-body" onSubmit={(e) => { e.preventDefault(); void fromLink(); }}>
            <input className="recipe-input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" aria-label={t('recipes.fromLink')} autoFocus />
            <button type="submit" className="recipes-add" disabled={busy || !url.trim()}>{busy ? t('recipes.reading') : t('recipes.read')}</button>
          </form>
        )}
        {source === 'text' && (
          <form className="recipe-dialog-body" onSubmit={(e) => { e.preventDefault(); fromText(); }}>
            <textarea className="recipe-input recipe-textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('recipes.textHint')} aria-label={t('recipes.fromText')} rows={10} autoFocus />
            <button type="submit" className="recipes-add" disabled={!text.trim()}>{t('recipes.read')}</button>
          </form>
        )}
        {source === 'photo' && (
          <div className="recipe-dialog-body">
            {aiTaskEntityId ? (
              <label className={`recipes-add recipe-file ${busy ? 'recipe-file--busy' : ''}`}>
                <Camera size={20} /> {busy ? t('recipes.reading') : t('recipes.pickPhoto')}
                <input type="file" accept="image/*" disabled={busy} onChange={(e) => void fromPhoto(e.target.files?.[0])} />
              </label>
            ) : (
              <p className="recipe-note">{t('recipes.photoNeedsAi')}</p>
            )}
          </div>
        )}
        {error && <p className="recipe-note recipe-note--error" role="alert">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}

function RecipeEditor({ draft, onCancel, onSave }: {
  draft: CookbookRecipe;
  onCancel: () => void;
  onSave: (recipe: CookbookRecipe) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(draft.name);
  const [servings, setServings] = useState(draft.servings ?? '');
  const [minutes, setMinutes] = useState(draft.totalMinutes ? String(draft.totalMinutes) : '');
  const [ingredients, setIngredients] = useState(draft.ingredients.join('\n'));
  const [steps, setSteps] = useState(() => {
    let section: string | undefined;
    return draft.steps.map((step) => {
      const head = step.section && step.section !== section ? `${step.section}:\n` : '';
      section = step.section;
      return head + step.text;
    }).join('\n');
  });
  const [saving, setSaving] = useState(false);

  const build = (): CookbookRecipe | null => {
    let section: string | undefined;
    const stepRows: CookbookRecipe['steps'] = [];
    for (const raw of steps.split('\n').map((line) => line.trim()).filter(Boolean)) {
      if (/:\s*$/.test(raw) && raw.length < 60) { section = raw.replace(/:\s*$/, ''); continue; }
      stepRows.push(section ? { section, text: raw } : { text: raw });
    }
    return normalizeRecipe({
      ...draft,
      name,
      servings,
      totalMinutes: Number(minutes) || null,
      ingredients: ingredients.split('\n'),
      steps: stepRows,
    }, draft.id);
  };
  const ready = build() != null;

  return createPortal(
    <div className="recipe-dialog-backdrop">
      <form
        className="recipe-dialog recipe-dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-label={draft.name || t('recipes.add')}
        onSubmit={async (e) => {
          e.preventDefault();
          const recipe = build();
          if (!recipe) return;
          setSaving(true);
          await onSave(recipe);
        }}
      >
        <header className="recipe-dialog-head">
          <input className="recipe-input recipe-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('recipes.name')} aria-label={t('recipes.name')} />
        </header>
        <div className="recipe-editor-row">
          <label>{t('recipes.servings')}<input className="recipe-input" value={servings} onChange={(e) => setServings(e.target.value)} /></label>
          <label>{t('recipes.minutes')}<input className="recipe-input" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <div className="recipe-editor-cols">
          <label>{t('recipes.ingredients')}<textarea className="recipe-input recipe-textarea" value={ingredients} onChange={(e) => setIngredients(e.target.value)} rows={14} /></label>
          <label>{t('recipes.steps')}<textarea className="recipe-input recipe-textarea" value={steps} onChange={(e) => setSteps(e.target.value)} rows={14} /></label>
        </div>
        <p className="recipe-note">{t('recipes.editorHint')}</p>
        <footer className="recipe-dialog-foot">
          <button type="button" className="recipe-secondary" onClick={onCancel}>{t('recipes.cancel')}</button>
          <button type="submit" className="recipes-add" disabled={!ready || saving}>{t('recipes.save')}</button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
