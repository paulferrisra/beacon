import { beforeEach, describe, expect, it } from 'vitest';
import { COOK_TEXT_DEFAULT, COOK_TEXT_SIZES, clampCookText, loadCookText, saveCookText } from './textSize';

describe('recipe text size', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to the ingredient size', () => {
    expect(COOK_TEXT_SIZES[loadCookText()]).toBe(19);
  });

  it('remembers a choice', () => {
    saveCookText(4);
    expect(loadCookText()).toBe(4);
  });

  it('keeps within the steps', () => {
    expect(clampCookText(-3)).toBe(0);
    expect(clampCookText(99)).toBe(COOK_TEXT_SIZES.length - 1);
    expect(clampCookText(Number.NaN)).toBe(COOK_TEXT_DEFAULT);
  });

  it('ignores junk in storage', () => {
    localStorage.setItem('beacon-cook-text-size', 'huge');
    expect(loadCookText()).toBe(COOK_TEXT_DEFAULT);
  });
});
