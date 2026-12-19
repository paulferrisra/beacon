import { describe, expect, it } from 'vitest';
import {
  checkUrl,
  durationMinutes,
  fetchPage,
  isPrivateAddress,
  parseRecipeHtml,
} from '../../lib/recipe-import.cjs';

const page = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

describe('recipe page parsing (fork)', () => {
  it('reads a Recipe inside @graph with sections, yield and times', () => {
    const html = page({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'x' },
        {
          '@type': ['Recipe', 'NewsArticle'],
          name: 'Pasta &amp; Beans',
          author: [{ '@type': 'Person', name: 'Melissa Clark' }],
          image: [{ url: 'https://static01.nyt.com/a.jpg' }],
          recipeYield: ['4', '4 servings'],
          prepTime: 'PT15M',
          cookTime: 'PT1H',
          recipeIngredient: ['1 &frac12; cups beans', '<b>2</b> tbsp oil'],
          recipeInstructions: [
            { '@type': 'HowToSection', name: 'For the beans', itemListElement: [{ '@type': 'HowToStep', text: 'Soak the beans.' }] },
            { '@type': 'HowToStep', text: '<p>Cook the pasta.</p>' },
          ],
        },
      ],
    });
    const recipe = parseRecipeHtml(html, 'https://cooking.nytimes.com/recipes/123');
    expect(recipe).toMatchObject({
      name: 'Pasta & Beans',
      author: 'Melissa Clark',
      image: 'https://static01.nyt.com/a.jpg',
      servings: '4 servings',
      totalMinutes: 75,
      sourceName: 'cooking.nytimes.com',
      ingredients: ['1 ½ cups beans', '2 tbsp oil'],
      steps: [{ section: 'For the beans', text: 'Soak the beans.' }, { text: 'Cook the pasta.' }],
    });
  });

  it('accepts string instructions and returns null without recipe data', () => {
    const recipe = parseRecipeHtml(page({ '@type': 'Recipe', name: 'Toast', recipeIngredient: 'Bread', recipeInstructions: 'Toast it.\nButter it.' }), 'https://x.se/r');
    expect(recipe?.steps).toEqual([{ text: 'Toast it.' }, { text: 'Butter it.' }]);
    expect(parseRecipeHtml('<html>no data</html>', 'https://x.se')).toBeNull();
    expect(parseRecipeHtml(page({ '@type': 'Recipe', name: 'Empty' }), 'https://x.se')).toBeNull();
  });

  it('reads ISO durations', () => {
    expect(durationMinutes('PT1H15M')).toBe(75);
    expect(durationMinutes('P0DT0H45M')).toBe(45);
    expect(durationMinutes('45 minutes')).toBeNull();
  });
});

describe('recipe fetch safety (fork)', () => {
  it('only allows public http(s) on normal ports', () => {
    expect(() => checkUrl('https://www.seriouseats.com/x')).not.toThrow();
    for (const bad of ['ftp://x.se', 'http://localhost/', 'http://homeassistant.local:8123', 'http://192.168.1.10/',
      'http://[::1]/', 'https://user:pw@x.se', 'https://x.se:8123/', 'file:///etc/passwd', 'not a url']) {
      expect(() => checkUrl(bad), bad).toThrow();
    }
  });

  it('knows private addresses', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.1.1', '172.20.0.1', '192.168.0.2', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    expect(isPrivateAddress('151.101.1.164')).toBe(false);
    expect(isPrivateAddress('2a04:4e42::164')).toBe(false);
  });

  it('re-checks redirects', async () => {
    const fetcher = async (url: URL) => (url.hostname === 'x.se' ? { redirect: 'http://192.168.1.1/admin' } : { body: '' });
    await expect(fetchPage('https://x.se/r', { fetcher })).rejects.toThrow('blocked_host');
  });
});
