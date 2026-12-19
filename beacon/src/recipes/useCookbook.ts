/**
 * Fork: the family cookbook. Saved under fork_cookbook; each recipe is also
 * written to Beacon's own recipe store (name + ingredients) so the meal
 * planner can pick it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadData, loadDataSync, saveData } from '../api/beacon-store';
import { callBeaconAction } from '../api/ha-rest';
import { useMealPlans } from '../hooks/useMealPlans';
import { COOKBOOK_KEY, cookbookOf, normalizeRecipe, type CookbookRecipe, type CookbookStore } from './model';

export function useCookbook() {
  const [recipes, setRecipes] = useState<CookbookRecipe[]>(() => cookbookOf(loadDataSync(COOKBOOK_KEY, null)));
  const [loaded, setLoaded] = useState(false);
  const { saveRecipe: savePlannerRecipe } = useMealPlans();
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  // Recipes shared from a phone are saved by the hub, so re-read now and then.
  useEffect(() => {
    let alive = true;
    const read = () => {
      void chain.current.then(() => loadData<unknown>(COOKBOOK_KEY, null)).then((raw) => {
        if (!alive) return;
        setRecipes(cookbookOf(raw));
        setLoaded(true);
      });
    };
    read();
    const timer = window.setInterval(read, 30_000);
    const onVisible = () => { if (document.visibilityState === 'visible') read(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  /** Writes run one at a time against the stored copy, so two screens don't overwrite each other. */
  const update = useCallback((change: (list: CookbookRecipe[]) => CookbookRecipe[]) => {
    setRecipes((prev) => change(prev));
    const next = chain.current.then(async () => {
      const stored = cookbookOf(await loadData<unknown>(COOKBOOK_KEY, null));
      const list = change(stored);
      const store: CookbookStore = { schema_version: 1, recipes: list };
      await saveData(COOKBOOK_KEY, store, { awaitServer: true });
      setRecipes(list);
    }).catch(() => {});
    chain.current = next;
    return next;
  }, []);

  const save = useCallback(async (draft: CookbookRecipe) => {
    const recipe = normalizeRecipe(draft, draft.id);
    if (!recipe) return null;
    await update((list) => (
      list.some((item) => item.id === recipe.id)
        ? list.map((item) => (item.id === recipe.id ? recipe : item))
        : [recipe, ...list]
    ));
    void savePlannerRecipe({
      id: recipe.id,
      name: recipe.name,
      ingredients: recipe.ingredients.filter((line) => !/:\s*$/.test(line)),
    });
    return recipe;
  }, [savePlannerRecipe, update]);

  const remove = useCallback(async (recipe: CookbookRecipe) => {
    await update((list) => list.filter((item) => item.id !== recipe.id));
    if (recipe.image) {
      void callBeaconAction('/beacon-action/recipe-image-remove', { name: recipe.image }).catch(() => {});
    }
  }, [update]);

  return { recipes, loaded, save, remove };
}

export type ImportError = 'bad_url' | 'blocked_host' | 'blocked_by_site' | 'no_recipe' | 'timeout' | 'too_large' | 'fetch_failed';

/** Ask Beacon's server to read a recipe page. Throws an ImportError code. */
export async function importFromLink(url: string, id: string): Promise<CookbookRecipe> {
  let data: unknown;
  try {
    data = await callBeaconAction('/beacon-action/recipe-import', { url, id });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    throw new Error(/^[a-z_]+$/.test(message) ? message : 'fetch_failed');
  }
  const recipe = normalizeRecipe((data as { recipe?: unknown })?.recipe, id);
  if (!recipe) throw new Error('no_recipe');
  return recipe;
}
