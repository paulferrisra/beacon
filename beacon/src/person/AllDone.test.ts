import { describe, expect, it } from 'vitest';
import { pickStyle } from './AllDone';

describe('pickStyle', () => {
  it('never repeats the last style', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(pickStyle('party', () => i / 50).id).not.toBe('party');
    }
  });

  it('can land on the poo', () => {
    const ids = new Set(Array.from({ length: 100 }, (_, i) => pickStyle(null, () => i / 100).id));
    expect(ids.has('poo')).toBe(true);
  });
});

describe('celebration emoji', () => {
  it('only uses emoji the frame (Android 8.1, Unicode 10) can draw', async () => {
    const src = await import('node:fs').then((fs) => fs.readFileSync('src/person/AllDone.tsx', 'utf8'));
    const block = src.slice(src.indexOf('const STYLES'), src.indexOf('];', src.indexOf('const STYLES')));
    const codes = [...block.matchAll(/\\u\{([0-9A-F]+)\}/g)].map((m) => parseInt(m[1], 16));
    // Unicode 11+ emoji start at U+1F94D (lacrosse) and U+1F97A, U+1F99A, U+1F9B0, U+1FA70...
    const tooNew = codes.filter((c) => (c >= 0x1F94D && c <= 0x1F94F) || (c >= 0x1F96C && c <= 0x1F97F)
      || (c >= 0x1F998 && c <= 0x1F9BF) || (c >= 0x1F9C1 && c <= 0x1F9CF) || c >= 0x1FA00);
    expect(codes.length).toBeGreaterThan(50);
    expect(tooNew).toEqual([]);
  });
});
