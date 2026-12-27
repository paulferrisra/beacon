import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rgbChannels } from '../hooks/useTheme';

// The kitchen frame runs Android System WebView 106 (Chrome 106). It has no color-mix(),
// oklch() or oklab(): a declaration using them is dropped and the element loses its colour.
// Tint with rgba(var(--x-rgb), alpha) instead.
describe('stylesheets for the frame', () => {
  it('use no colour functions newer than Chrome 106', () => {
    const dir = 'src/styles';
    const bad = readdirSync(dir)
      .filter((f) => f.endsWith('.css'))
      .flatMap((f) => {
        const css = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        return [...css.matchAll(/\b(color-mix|oklch|oklab)\(/g)].map((m) => `${f}: ${m[1]}()`);
      });
    expect(bad).toEqual([]);
  });

  it('keep the music progress lines still between ticks', () => {
    const css = readFileSync('src/styles/music.css', 'utf8');
    const rules = [...css.matchAll(/\.(?:now-playing|music)-progress-fill\s*\{([^}]*)\}/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, ''));
    expect(rules).toHaveLength(2);
    expect(rules.filter((r) => /transition|animation/.test(r))).toEqual([]);
  });

  it('declare every rgb channel variable they use', () => {
    const dir = 'src/styles';
    const css = readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    const used = new Set([...css.matchAll(/var\((--[a-z-]+-rgb)\b/g)].map((m) => m[1]));
    // Set from JavaScript rather than declared in a stylesheet.
    const fromJs = new Set(['--focus-accent-rgb']);
    const missing = [...used].filter((v) => !fromJs.has(v) && !new RegExp(`${v}\\s*:`).test(css));
    expect(missing).toEqual([]);
  });
});

describe('rgbChannels', () => {
  it('turns hex into rgba() channels', () => {
    expect(rgbChannels('#3b82f6')).toBe('59, 130, 246');
    expect(rgbChannels('#FFF')).toBe('255, 255, 255');
    expect(rgbChannels('rgb(1, 2, 3)')).toBeNull();
    expect(rgbChannels(undefined)).toBeNull();
  });
});
