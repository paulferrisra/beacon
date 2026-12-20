/**
 * Fork: text size for the recipe view, shared by ingredients and method.
 * Kept per device, since the kitchen frame and a phone want different sizes.
 */
export const COOK_TEXT_SIZES = [15, 17, 19, 22, 25, 28] as const;
export const COOK_TEXT_DEFAULT = 2; // 19px, the old ingredient size
const KEY = 'beacon-cook-text-size';

export function clampCookText(index: number): number {
  if (!Number.isFinite(index)) return COOK_TEXT_DEFAULT;
  return Math.min(COOK_TEXT_SIZES.length - 1, Math.max(0, Math.round(index)));
}

export function loadCookText(): number {
  try {
    const raw = localStorage.getItem(KEY);
    return raw == null ? COOK_TEXT_DEFAULT : clampCookText(Number(raw));
  } catch {
    return COOK_TEXT_DEFAULT;
  }
}

export function saveCookText(index: number): void {
  try {
    localStorage.setItem(KEY, String(clampCookText(index)));
  } catch {
    /* private mode: size lasts for this visit only */
  }
}
