/**
 * Fork: scale the quantities in an ingredient line.
 * "1 1/2 cups flour" ×2 → "3 cups flour"; "2–3 cloves" and "4 to 6 tbsp" scale
 * both ends; "1,5 dl mjölk" ×2 → "3 dl mjölk". A second measure after the
 * unit scales too: "4 tablespoons/20 grams", "1 cup (240 ml)". Amounts that
 * aren't quantities stay as written: "Juice of 1 lemon", and a pack size right
 * after the count ("1 (400-gram) block tofu" ×2 → "2 (400-gram) block").
 */

const UNICODE: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])`;
const RANGE = String.raw`(\s*[-–]\s*|\s+(?:to|or|till|eller)\s+)(${NUMBER})`;
const LEADING = new RegExp(String.raw`^(\s*)(${NUMBER})(?:${RANGE})?`);
// A second measure: after "/" or "(", followed by a unit ("/20 to 30 grams", "(240 ml)").
const ALTERNATE = new RegExp(String.raw`([/(]\s*)(${NUMBER})(?:${RANGE})?(?=\s*[A-Za-zÅÄÖåäö])`, 'g');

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

function scaleRange(first: string, sep: string | undefined, second: string | undefined, factor: number): string | null {
  const a = parseAmount(first);
  if (a == null || a === 0) return null;
  const comma = /\d,\d/.test(first + (second ?? ''));
  let out = formatAmount(a * factor, comma);
  if (sep && second) {
    const b = parseAmount(second);
    out += b == null ? `${sep}${second}` : `${sep}${formatAmount(b * factor, comma)}`;
  }
  return out;
}

export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1) return line;
  const match = line.match(LEADING);
  if (!match) return line;
  const lead = scaleRange(match[2], match[3], match[4], factor);
  if (lead == null) return line;
  let rest = line.slice(match[0].length);
  // A pack size straight after the count stays as it is.
  let kept = '';
  const pack = rest.match(/^\s*\([^)]*\)/);
  if (pack) {
    kept = pack[0];
    rest = rest.slice(pack[0].length);
  }
  rest = rest.replace(ALTERNATE, (whole, open: string, first: string, sep?: string, second?: string, offset?: number, all?: string) => {
    // "(15 oz each)" is per item, not a total.
    if (open.startsWith('(') && typeof offset === 'number' && all && /^[^)]*\beach\b/.test(all.slice(offset))) return whole;
    const scaled = scaleRange(first, sep, second, factor);
    return scaled == null ? whole : `${open}${scaled}`;
  });
  return `${match[1]}${lead}${kept}${rest}`;
}
