import { describe, expect, it } from 'vitest';
import { recipeFromTaskResult } from './ai-read';

describe('recipeFromTaskResult (fork)', () => {
  it('reads the AI Task response shape', () => {
    const recipe = recipeFromTaskResult({
      service_response: {
        data: {
          name: 'Kanelbullar',
          servings: '30 st',
          total_minutes: 120,
          ingredients: [{ line: '50 g jäst' }, { line: '5 dl mjölk' }],
          steps: [{ text: 'Värm mjölken.' }, { text: 'Lös jästen.' }],
        },
      },
    });
    expect(recipe).toMatchObject({
      name: 'Kanelbullar',
      servings: '30 st',
      totalMinutes: 120,
      ingredients: ['50 g jäst', '5 dl mjölk'],
      steps: [{ text: 'Värm mjölken.' }, { text: 'Lös jästen.' }],
    });
    expect(recipe?.id).toMatch(/^br_/);
  });

  it('returns null for an empty read', () => {
    expect(recipeFromTaskResult({ service_response: { data: { name: '', ingredients: [], steps: [] } } })).toBeNull();
    expect(recipeFromTaskResult('nope')).toBeNull();
  });
});
