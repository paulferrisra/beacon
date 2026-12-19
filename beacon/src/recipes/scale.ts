/**
 * Fork: scale the quantity at the start of an ingredient line.
 * "1 1/2 cups flour" ×2 → "3 cups flour"; "2–3 cloves" ×2 → "4–6 cloves";
 * "1,5 dl mjölk" ×2 → "3 dl mjölk". Only the leading amount changes, so
 * "Juice of 1 lemon" stays as written.
 */

const UNICODE: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])`;
const LEADING = new RegExp(String.raw`^(\s*)(${NUMBER})(\s*[-–]\s*(${NUMBER}))?`);

export function parseAmount(raw: string): number | null {
  const textValue = raw.trim();
  let total = 0;
  const unicode = textValue.match(/[¼½¾⅓⅔⅛⅜⅝⅞]$/);
  let rest = textValue;
  if (unicode) {
    total += UNICODE[unicode[0]];
    rest = textValue.slice(0, -1).trim();
    if (!rest) return total;
  }
  const mixed = rest.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return total + Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = rest.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[2]) === 0 ? null : total + Number(fraction[1]) / Number(fraction[2]);
  const plain = Number(rest.replace(',', '.'));
  return Number.isFinite(plain) ? total + plain : null;
}

const NICE: Array<[number, string]> = [[0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']];

export function formatAmount(value: number, decimalComma: boolean): string {
  const whole = Math.floor(value + 1e-9);
  const part = value - whole;
  if (part < 0.02) return String(whole);
  // Swedish-style amounts ("1,5 dl") stay as decimals.
  for (const [frac, glyph] of decimalComma ? [] : NICE) {
    if (Math.abs(part - frac) < 0.02) return whole ? `${whole}${glyph}` : glyph;
  }
  const rounded = Math.round(value * 10) / 10;
  const out = String(rounded);
  return decimalComma ? out.replace('.', ',') : out;
}

export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1) return line;
  const match = line.match(LEADING);
  if (!match) return line;
  const first = parseAmount(match[2]);
  if (first == null || first === 0) return line;
  const comma = /\d,\d/.test(match[0]);
  let scaled = formatAmount(first * factor, comma);
  if (match[4]) {
    const second = parseAmount(match[4]);
    if (second != null) scaled += `–${formatAmount(second * factor, comma)}`;
  }
  return `${match[1]}${scaled}${line.slice(match[0].length)}`;
}
