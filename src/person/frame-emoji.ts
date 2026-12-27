/**
 * The kitchen frame runs Android 8.1, whose emoji font stops at Emoji 5.0 (Unicode 10).
 * Newer emoji show there as empty boxes, so every emoji Beacon offers must pass this.
 */
const TOO_NEW: ReadonlyArray<readonly [number, number]> = [
  [0x1f6d5, 0x1f6df],
  [0x1f6f9, 0x1f6ff],
  [0x1f7e0, 0x1f7ff],
  [0x1f90c, 0x1f90f],
  [0x1f93f, 0x1f93f],
  [0x1f94d, 0x1f94f],
  [0x1f96c, 0x1f97f],
  [0x1f998, 0x1f9bf], // includes the hair components U+1F9B0–1F9B3
  [0x1f9c1, 0x1f9cf],
  [0x1f9e7, 0x1f9ff],
  [0x1fa00, 0x1faff],
];

/** Newer emoji Beacon ships a font for, on chore and routine icons only (styles/chore-emoji.css). */
export const BUNDLED_EMOJI: readonly string[] = ['🧹', '🧽', '🧺'];

const ZWJ = 0x200d;
const PERSON = 0x1f9d1;

function tooNew(cp: number): boolean {
  return TOO_NEW.some(([from, to]) => cp >= from && cp <= to);
}

/** True when Android 8.1 draws this emoji as one picture. */
export function frameCanDraw(emoji: string): boolean {
  const cps = Array.from(emoji, (ch) => ch.codePointAt(0) ?? 0);
  if (cps.some(tooNew)) return false;
  // U+1F9D1 (person) joined by ZWJ, e.g. person astronaut, is Emoji 12.1: the frame shows
  // two separate pictures. Use the woman or man version (Emoji 4.0) instead.
  return !cps.some((cp, i) => cp === PERSON && cps[i + 1] === ZWJ);
}

/** Emoji in a piece of text that the frame can't draw. */
export function emojiTheFrameCantDraw(text: string): string[] {
  const found = new Set<string>();
  const cps = Array.from(text, (ch) => ch.codePointAt(0) ?? 0);
  cps.forEach((cp, i) => {
    if (tooNew(cp)) found.add(String.fromCodePoint(cp));
    if (cp === PERSON && cps[i + 1] === ZWJ) found.add(String.fromCodePoint(cp, ZWJ, cps[i + 2] ?? 0));
  });
  return [...found];
}
