import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { removeSharedRecipe, saveSharedRecipe } from '../../lib/recipe-store.cjs';
import { parseJsonLdTexts, parseRecipeBlocks } from '../../lib/recipe-import.cjs';

const recipe = {
  name: 'Soup',
  sourceUrl: 'https://www.seriouseats.com/soup',
  ingredients: ['For the base:', '1 onion'],
  steps: [{ text: 'Cook.' }],
};

describe('shared recipes (fork)', () => {
  it('adds once per page and mirrors to the meal planner', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'recipes-'));
    writeFileSync(join(dir, 'beacon_recipes.json'), JSON.stringify({ schema_version: 1, recipes: [{ id: 'br_old1', name: 'Old', ingredients: [] }] }));
    const first = await saveSharedRecipe(dir, recipe, async (id: string) => `beacon-recipe-image/${id}.jpg`);
    const second = await saveSharedRecipe(dir, { ...recipe, name: 'Soup 2' }, async () => '');
    expect(first.updated).toBe(false);
    expect(second).toEqual({ id: first.id, updated: true });
    const cookbook = JSON.parse(readFileSync(join(dir, 'fork_cookbook.json'), 'utf8'));
    expect(cookbook.recipes).toHaveLength(1);
    expect(cookbook.recipes[0]).toMatchObject({ name: 'Soup 2', image: `beacon-recipe-image/${first.id}.jpg` });
    const planner = JSON.parse(readFileSync(join(dir, 'beacon_recipes.json'), 'utf8'));
    expect(planner.recipes.map((r: { name: string }) => r.name)).toEqual(['Old', 'Soup 2']);
    expect(planner.recipes[1].ingredients).toEqual(['1 onion']);
  });

  it('reads JSON-LD texts sent from the phone', () => {
    const texts = ['not json', JSON.stringify({ '@type': 'Recipe', name: 'Toast', recipeIngredient: ['Bread'], recipeInstructions: [{ '@type': 'HowToStep', text: 'Toast.' }] })];
    expect(parseRecipeBlocks(parseJsonLdTexts(texts), 'https://x.se/t')).toMatchObject({ name: 'Toast', steps: [{ text: 'Toast.' }] });
    expect(parseJsonLdTexts('nope')).toEqual([]);
  });

  it('marks only recipes the family did not have as new from email, and can remove one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'recipes-'));
    const kept = await saveSharedRecipe(dir, recipe, async () => '');
    const again = await saveSharedRecipe(dir, { ...recipe, fromEmail: 'Robin' }, async () => '');
    const fresh = await saveSharedRecipe(dir, { ...recipe, sourceUrl: undefined, name: 'Dal', fromEmail: 'Robin' }, async () => '');
    let cookbook = JSON.parse(readFileSync(join(dir, 'fork_cookbook.json'), 'utf8'));
    expect(again.id).toBe(kept.id);
    expect(cookbook.recipes.find((r: { id: string }) => r.id === kept.id).fromEmail).toBeUndefined();
    expect(cookbook.recipes.find((r: { id: string }) => r.id === fresh.id).fromEmail).toBe('Robin');
    expect(await removeSharedRecipe(dir, fresh.id)).toBe(true);
    expect(await removeSharedRecipe(dir, fresh.id)).toBe(false);
    cookbook = JSON.parse(readFileSync(join(dir, 'fork_cookbook.json'), 'utf8'));
    expect(cookbook.recipes.map((r: { name: string }) => r.name)).toEqual(['Soup']);
    const planner = JSON.parse(readFileSync(join(dir, 'beacon_recipes.json'), 'utf8'));
    expect(planner.recipes.map((r: { name: string }) => r.name)).toEqual(['Soup']);
  });
});
