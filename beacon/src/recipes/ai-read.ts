/**
 * Fork: read a recipe from a photo or screenshot with Home Assistant's AI
 * Task entity (the same Gemini set-up Magic Import uses). The photo goes to
 * HA's local media folder for the call and is removed straight after.
 */
import type { HomeAssistantClient } from '../api/homeassistant';
import { imageTaskDeps } from '../import/ha-media';
import { jsonFromAgentText } from '../import/schema';
import { normalizeRecipe, type CookbookRecipe } from './model';

const text = { selector: { text: {} } };

export const RECIPE_STRUCTURE = {
  name: { description: 'Recipe title', required: true, ...text },
  servings: { description: 'Servings or yield as written, e.g. "4 servings". Empty if not shown.', ...text },
  total_minutes: { description: 'Total time in minutes. 0 if not shown.', selector: { number: { min: 0, max: 2880 } } },
  ingredients: {
    description: 'Every ingredient line exactly as written, in order, with amounts. Section headings end with a colon.',
    required: true,
    selector: { object: { multiple: true, fields: { line: { ...text, required: true } } } },
  },
  steps: {
    description: 'Every method step in order, exactly as written, without step numbers.',
    required: true,
    selector: { object: { multiple: true, fields: { text: { ...text, required: true } } } },
  },
};

const INSTRUCTIONS = [
  'The attachment shows a recipe: a cookbook page, a screenshot or a handwritten card.',
  'Copy it out. Keep the original language and wording, and every amount.',
  'If several photos of one recipe are combined, read them in order.',
  'Return only what the recipe says; do not add ingredients or steps.',
].join(' ');

function findShape(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 6 || value == null) return null;
  if (typeof value === 'string') return findShape(jsonFromAgentText(value), depth + 1);
  if (typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.name === 'string' && Array.isArray(record.ingredients)) return record;
  for (const key of ['service_response', 'data', 'response', 'result']) {
    const found = key in record ? findShape(record[key], depth + 1) : null;
    if (found) return found;
  }
  return null;
}

/** AI Task output → recipe, or null. Exported for tests. */
export function recipeFromTaskResult(payload: unknown): CookbookRecipe | null {
  const shape = findShape(payload);
  if (!shape) return null;
  const ingredients = (shape.ingredients as unknown[]).map((row) => (
    typeof row === 'string' ? row : (row && typeof row === 'object' ? String((row as { line?: unknown }).line ?? '') : '')
  ));
  const steps = Array.isArray(shape.steps)
    ? shape.steps.map((row) => (typeof row === 'string' ? { text: row } : row))
    : [];
  const minutes = Number(shape.total_minutes);
  return normalizeRecipe({
    name: shape.name,
    servings: shape.servings,
    totalMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : null,
    ingredients,
    steps,
  });
}

export async function readRecipePhoto(
  getClient: () => HomeAssistantClient | null,
  entityId: string,
  image: { blob: Blob; mime: string; filename: string },
): Promise<CookbookRecipe> {
  const deps = imageTaskDeps(getClient, entityId);
  const folder = await deps.browseFolder();
  const mediaId = await deps.uploadMedia(image.blob, image.filename, image.mime, folder);
  let recipe: CookbookRecipe | null = null;
  try {
    const payload = await deps.generateData({
      task_name: 'Beacon recipe import',
      instructions: INSTRUCTIONS,
      entity_id: entityId,
      structure: RECIPE_STRUCTURE,
      attachments: [{ media_content_id: mediaId, media_content_type: image.mime }],
    });
    recipe = recipeFromTaskResult(payload);
  } finally {
    await deps.removeMedia(mediaId).catch(() => {});
  }
  if (!recipe) throw new Error('no_recipe');
  return recipe;
}
