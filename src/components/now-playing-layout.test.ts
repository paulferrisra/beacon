import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * The now-playing bar is a child of the .beacon grid. With no set place it
 * landed in the menu column, below the screen, and focusing it scrolled the
 * whole hub up by its height.
 */

const css = readFileSync(path.resolve(__dirname, '../styles/beacon.css'), 'utf-8');

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`Rule "${selector}" not found in beacon.css`);
  return match[1];
}

describe('now-playing bar layout', () => {
  it('gives the bar its own row under the view', () => {
    expect(ruleBody('.beacon')).toMatch(/grid-template-rows:\s*minmax\(0,\s*1fr\)\s+auto/);
    expect(ruleBody('.beacon > .beacon-main')).toMatch(/grid-row:\s*1/);
    expect(ruleBody('.beacon > .now-playing-bar')).toMatch(/grid-row:\s*2/);
  });

  it('keeps the bar out of the menu column on either side', () => {
    expect(ruleBody('  .beacon--sidebar-left:not(.beacon--compact) > .now-playing-bar')).toMatch(/grid-column:\s*2/);
    expect(ruleBody('  .beacon--sidebar-right:not(.beacon--compact) > .now-playing-bar')).toMatch(/grid-column:\s*1/);
  });

  it('sets no menu column on phones, where the page is one column', () => {
    const wide = css.match(/@media \(min-width: 769px\) \{\n  \.beacon--sidebar-left[^\n]*now-playing-bar/);
    expect(wide).not.toBeNull();
    expect(css.match(/now-playing-bar \{ grid-column/g)).toHaveLength(2);
  });

  it('lifts the floating buttons above the bar everywhere they are placed', () => {
    const offsets = css.match(/--fab-bottom: calc\([^;]*;/g) ?? [];
    expect(offsets.length).toBeGreaterThan(0);
    for (const offset of offsets) expect(offset).toContain('--now-playing-height');
  });
});
