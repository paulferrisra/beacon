import { describe, expect, it } from 'vitest';
import { JOKES, nextJoke } from './jokes';

describe('jokes', () => {
  it('has plenty, with no repeats', () => {
    expect(JOKES.length).toBeGreaterThanOrEqual(400);
    expect(new Set(JOKES.map((j) => j.q)).size).toBe(JOKES.length);
    expect(JOKES.filter((j) => j.poo).length).toBeGreaterThan(80);
  });

  it('gets through the whole list before repeating', () => {
    const seen: string[] = [];
    for (let i = 0; i < JOKES.length; i += 1) seen.push(nextJoke(seen, i % 2 === 0).q);
    expect(new Set(seen).size).toBe(JOKES.length);
  });

  it('gives a poo joke when asked', () => {
    for (let i = 0; i < 20; i += 1) expect(nextJoke([], true).poo).toBe(true);
  });
});
