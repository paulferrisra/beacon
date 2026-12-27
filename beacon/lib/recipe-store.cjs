'use strict';

/**
 * Fork: save a recipe on the hub without a browser – used by the phone's
 * "Add to Beacon" share sheet. Writes the cookbook (fork_cookbook.json) and
 * mirrors name + ingredients into Beacon's recipe store for the meal
 * planner, the same way the Recipes tab does.
 */

const crypto = require('crypto');
const { removeThumb } = require('./recipe-thumbs.cjs');
const fsp = require('fs/promises');
const path = require('path');

const COOKBOOK_FILE = 'fork_cookbook.json';
const PLANNER_FILE = 'beacon_recipes.json';

function createRecipeId() {
  return `br_${crypto.randomBytes(6).toString('hex')}`;
}

async function readJson(file) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
  await fsp.rename(tmp, file);
}

/** One write at a time inside this process. */
let queue = Promise.resolve();
function serial(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

/**
 * Add a recipe, or replace the one already saved from the same page.
 * `withImage(id)` is called once the id is known and returns the stored image path or ''.
 * Returns { id, updated }.
 */
function saveSharedRecipe(dataDir, recipe, withImage) {
  return serial(async () => {
    const cookbookPath = path.join(dataDir, COOKBOOK_FILE);
    const stored = await readJson(cookbookPath);
    if (stored != null && !(stored && Array.isArray(stored.recipes))) throw new Error('cookbook_unreadable');
    const list = stored ? stored.recipes : [];
    const existing = recipe.sourceUrl ? list.find((item) => item && item.sourceUrl === recipe.sourceUrl) : null;
    const id = existing ? existing.id : createRecipeId();
    const image = (await withImage(id)) || (existing && existing.image) || undefined;
    const saved = {
      ...recipe,
      id,
      image,
      addedAt: existing ? existing.addedAt : new Date().toISOString(),
    };
    // Fork: re-sharing a recipe keeps what the family set on it.
    if (existing && existing.favourite === true) saved.favourite = true;
    if (existing && [7, 14, 28].includes(existing.every)) saved.every = existing.every === 7 ? 14 : existing.every;
    if (existing && existing.side === true) { saved.side = true; delete saved.every; }
    if (existing && ['winter', 'summer'].includes(existing.season)) saved.season = existing.season;
    if (existing && Array.isArray(existing.goesWith) && existing.goesWith.length) saved.goesWith = existing.goesWith;
    // Fork: "new from email" only marks a recipe the family didn't have.
    if (existing) {
      if (typeof existing.fromEmail === 'string') saved.fromEmail = existing.fromEmail;
      else delete saved.fromEmail;
    }
    const next = existing
      ? list.map((item) => (item.id === id ? saved : item))
      : [saved, ...list];
    await writeJson(cookbookPath, { schema_version: 1, recipes: next });

    // Meal planner copy. Leave an unexpected file alone rather than overwrite it.
    const plannerPath = path.join(dataDir, PLANNER_FILE);
    const planner = await readJson(plannerPath).catch(() => undefined);
    const plannerOk = planner == null || (planner.schema_version === 1 && Array.isArray(planner.recipes));
    if (plannerOk) {
      const rows = planner ? planner.recipes : [];
      const row = { id, name: saved.name, ingredients: saved.ingredients.filter((line) => !/:\s*$/.test(line)) };
      const plannerNext = rows.some((item) => item && item.id === id)
        ? rows.map((item) => (item.id === id ? row : item))
        : [...rows, row];
      await writeJson(plannerPath, { schema_version: 1, recipes: plannerNext });
    }
    return { id, updated: Boolean(existing) };
  });
}

/** Take a recipe out of the cookbook, the planner's copy and its photo. Returns false if it wasn't there. */
function removeSharedRecipe(dataDir, id) {
  return serial(async () => {
    const cookbookPath = path.join(dataDir, COOKBOOK_FILE);
    const stored = await readJson(cookbookPath);
    if (!stored || !Array.isArray(stored.recipes)) return false;
    const recipe = stored.recipes.find((item) => item && item.id === id);
    if (!recipe) return false;
    await writeJson(cookbookPath, { ...stored, recipes: stored.recipes.filter((item) => item !== recipe) });
    const plannerPath = path.join(dataDir, PLANNER_FILE);
    const planner = await readJson(plannerPath).catch(() => undefined);
    if (planner && planner.schema_version === 1 && Array.isArray(planner.recipes)) {
      await writeJson(plannerPath, { ...planner, recipes: planner.recipes.filter((item) => !item || item.id !== id) });
    }
    const image = typeof recipe.image === 'string' ? recipe.image.match(/^beacon-recipe-image\/([a-z0-9_-]+\.(?:jpg|png|webp))$/) : null;
    if (image) await fsp.unlink(path.join(dataDir, 'recipe-images', image[1])).catch(() => {});
    if (image) await removeThumb(dataDir, image[1]);
    return true;
  });
}

module.exports = { saveSharedRecipe, removeSharedRecipe, createRecipeId };
