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
