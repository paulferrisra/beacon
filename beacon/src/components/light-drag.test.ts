import { describe, expect, it } from 'vitest';
import { dragPercent } from './HomeView';

describe('dragPercent (fork: drag across a light to dim it)', () => {
  it('maps the finger across the tile to 0–100 in steps of 5', () => {
    expect(dragPercent(100, 100, 200)).toBe(0);
    expect(dragPercent(300, 100, 200)).toBe(100);
    expect(dragPercent(200, 100, 200)).toBe(50);
    expect(dragPercent(147, 100, 200)).toBe(25);
  });

  it('stays in range past the edges', () => {
    expect(dragPercent(40, 100, 200)).toBe(0);
    expect(dragPercent(900, 100, 200)).toBe(100);
    expect(dragPercent(10, 0, 0)).toBe(0);
  });
});
