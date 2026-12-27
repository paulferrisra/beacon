/**
 * Fork: a recipe line or a shopping-list item → what to buy and how much.
 * "2 (28-ounce) cans whole peeled tomatoes, crushed" → Canned tomatoes, 2 cans.
 * US measures become metric, so lines from different recipes add up.
 * When unsure, two things stay two things: a wrong merge loses an item.
 */
import { parseAmount } from '../recipes/scale';
import { isNoiseWord, stem } from '../recipes/step-ingredients';
import { GROCERIES, GROCERY_BY_KEY, type Grocery } from './groceries';

/** g and ml add up across units; the rest are counted: '' is "2 onions", 'clove', 'can'… */
export type Unit = 'g' | 'ml' | '' | 'clove' | 'can' | 'bunch' | 'slice' | 'sprig' | 'pack' | 'head' | 'stick';
export type Amounts = Partial<Record<Unit, number>>;

export interface ShoppingLine {
  key: string;
  name: string;
  /** Swedish name, when Beacon knows it. */
  sv?: string;
  amounts: Amounts;
  pantry: boolean;
}

const UNITS: Array<[Unit, number, string]> = [
  ['g', 1, 'g gram grams gr'], ['g', 100, 'hg hekto'], ['g', 1000, 'kg kilo kilos kilogram kilograms'],
  ['g', 28.35, 'oz ounce ounces'], ['g', 453.6, 'lb lbs pound pounds'],
  ['ml', 1, 'ml krm milliliter milliliters'], ['ml', 10, 'cl'], ['ml', 100, 'dl deciliter'], ['ml', 1000, 'l liter litre liters litres'],
  ['ml', 5, 'tsp tsps teaspoon teaspoons tsk'], ['ml', 15, 'tbsp tbsps tablespoon tablespoons msk'],
  ['ml', 240, 'cup cups'], ['ml', 473, 'pint pints'], ['ml', 946, 'quart quarts'],
  ['clove', 1, 'clove cloves klyfta klyftor'], ['can', 1, 'can cans tin tins burk burkar jar jars'],
  ['bunch', 1, 'bunch bunches knippe knippen kruka krukor'], ['slice', 1, 'slice slices skiva skivor'],
  ['sprig', 1, 'sprig sprigs stem stems kvist kvistar'], ['head', 1, 'head heads huvud huvuden'],
  ['pack', 1, 'pack packs packet packets package packages bag bags förp förpackning paket påse påsar box boxes'],
  ['stick', 1, 'stick sticks stalk stalks rib ribs'], ['', 1, 'st styck stycken'],
];
const UNIT_OF = new Map(UNITS.flatMap(([unit, factor, words]) => words.split(' ').map((w) => [w, { unit, factor }] as const)));

const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])`;
const AMOUNT = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:[-–]|to|or|till|eller)\s*(${NUMBER}))?`, 'i');
const SIZES = new Set('small medium large big heaped level packed generous scant heaping stor stora liten små mellanstor mellanstora'.split(' '));
/** Kinds that don't change what goes in the basket. */
const KINDS = new Set('italian japanese english persian thai korean russet yukon gold waxy lacinato tuscan curly plain neutral hearty hass flat pale tender very aged about ca ekologisk ekologiska eko organic färsk färska fresh loaf lightly little'.split(' '));

interface Form { words: string[]; grocery: Grocery }
const wordsOf = (text: string) => text.toLowerCase().normalize('NFC').match(/\p{L}+/gu) ?? [];
const FORMS = new Map<string, Form[]>();
for (const grocery of GROCERIES) {
  for (const form of grocery.forms) {
    const words = wordsOf(form).map((w) => stem(w, false));
    // Looked up by its last word: "sesame oil" is an oil, not a sesame.
    const last = words[words.length - 1];
    if (last) FORMS.set(last, [...(FORMS.get(last) ?? []), { words, grocery }]);
  }
}

/** The known grocery these words name, if nothing left over could make it something else. */
function known(words: string[]): Grocery | null {
  return match(words) ?? match(words.filter((w) => !isNoiseWord(w) && !KINDS.has(w)));
}

function match(words: string[]): Grocery | null {
  const stems = words.map((w) => stem(w, false));
  const spare = (i: number) => isNoiseWord(words[i]) || KINDS.has(words[i]);
  let best: Form | null = null;
  for (let end = stems.length; end > 0; end -= 1) {
    for (const form of FORMS.get(stems[end - 1]) ?? []) {
      const start = end - form.words.length;
      if (start < 0 || !form.words.every((w, i) => w === stems[start + i])) continue;
      if (!words.every((_, i) => (i >= start && i < end) || spare(i))) continue;
      if (!best || form.words.length > best.words.length) best = form;
    }
  }
  return best?.grocery ?? null;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function addAmount(into: Amounts, unit: Unit, value: number): void {
  into[unit] = (into[unit] ?? 0) + value;
}

function takeAmount(text: string): { amounts: Amounts; rest: string } {
  const amounts: Amounts = {};
  const match = text.match(AMOUNT);
  if (!match) return { amounts, rest: text };
  // "2–3 cloves": buy enough for the higher one.
  const value = parseAmount(match[2] ?? match[1]);
  let rest = text.slice(match[0].length);
  // "1½-inch knob of ginger" is a size, not an amount.
  if (/^\s*-?\s*(?:inch|cm)\b/i.test(rest)) return { amounts, rest: rest.replace(/^\s*-?\s*(?:inch|cm)\b(?:\s+(?:piece|knob|bit))?/i, '') };
  let word = rest.match(/^\s*(\p{L}+)\.?/u);
  while (word && SIZES.has(word[1].toLowerCase())) {
    rest = rest.slice(word[0].length);
    word = rest.match(/^\s*(\p{L}+)\.?/u);
  }
  if (word && /^(?:pinch(?:es)?|dash|handfuls?|nypa|näve)$/i.test(word[1])) return { amounts, rest: rest.slice(word[0].length) };
  const unit = word && UNIT_OF.get(word[1].toLowerCase());
  if (unit && word) rest = rest.slice(word[0].length);
  if (value) addAmount(amounts, unit?.unit ?? '', value * (unit?.factor ?? 1));
  return { amounts, rest };
}

/** "Mjölk 2 l", "Onions, 3" and "Garlic, 5 cloves + 2 tsp": the amount can come last too. */
function trailingAmount(text: string): { name: string; amounts: Amounts } | null {
  const match = text.match(new RegExp(String.raw`^(\D*\p{L}\D*?)[,\s]\s*(?:x\s*)?(${NUMBER}\s*\p{L}*(?:\s\+\s${NUMBER}\s*\p{L}*)*)$`, 'iu'));
  if (!match) return null;
  const amounts: Amounts = {};
  for (const part of match[2].split(' + ')) {
    const taken = takeAmount(part.trim());
    if (taken.rest.trim()) return null;
    for (const [unit, value] of Object.entries(taken.amounts)) addAmount(amounts, unit as Unit, value);
  }
  return { name: match[1].replace(/,\s*$/, ''), amounts };
}

function build(words: string[], amounts: Amounts): ShoppingLine | null {
  let grocery = known(words);
  if (grocery?.key === 'tomatoes' && amounts.can) grocery = GROCERY_BY_KEY.get('canned tomatoes') ?? grocery;
  // "1 tsk paprika" is the spice; "2 paprika" is the vegetable.
  if (grocery?.key === 'bell peppers' && amounts.ml && words.includes('paprika')) grocery = GROCERY_BY_KEY.get('paprika powder') ?? grocery;
  if (grocery?.key === 'bell peppers' && amounts.ml && amounts.ml < 60) grocery = GROCERY_BY_KEY.get('chilli flakes') ?? grocery;
  // "2 garlic cloves" and "2 cloves garlic" add up.
  if (grocery?.key === 'garlic' && amounts[''] && words.some((w) => /^(?:cloves?|vitlöksklyft(?:a|or))$/.test(w))) amounts = { clove: amounts[''] };
  if (grocery) return grocery.never ? null : { key: grocery.key, name: grocery.name, sv: grocery.sv, amounts, pantry: grocery.pantry };
  const kept = words.filter((w) => !isNoiseWord(w));
  const named = kept.length > 0 ? kept : words;
  if (named.length === 0) return null;
  return { key: named.map((w) => stem(w, false)).join(' '), name: capital(named.join(' ')), amounts, pantry: false };
}

/** One line can hold two things ("salt and pepper") or none ("2 cups water"). */
export function parseShoppingLine(raw: string): ShoppingLine[] {
  const text = raw.normalize('NFC')
    .replace(/\([^)]*\)/g, ' ')
    // A second measure: "4 to 6 tablespoons/20 to 30 grams".
    .replace(/(\p{L})\/\d[\d\s.,/½¼¾⅓⅔–-]*(?:(?:to|till)\s+[\d.,]+)?\s*(?:g|grams?|ml|oz|ounces?)\b/iu, '$1')
    // "corn- or potato starch" is two starches.
    .replace(/(\p{L}+)-\s+(or|and|eller|och)\s+(\p{L}+)\s+(\p{L}+)/giu, '$1 $4 $2 $3 $4')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:up to|about|approx\.?|ca\.?|cirka)\s+/i, '');
  if (!text) return [];
  const last = AMOUNT.test(text) ? null : trailingAmount(text);
  const taken = last ? { amounts: last.amounts, rest: last.name } : takeAmount(text);
  let amounts = taken.amounts;
  let rest = taken.rest.trim();
  // "Juice of 1/2 a lemon", "3 cloves of garlic"
  const of = rest.match(/^(?:.*\s)?(?:of|av|from)\s+(.+)$/i);
  if (of && !/,/.test(rest.slice(0, rest.length - of[1].length))) {
    const inner = takeAmount(of[1].trim());
    rest = inner.rest.trim();
    if (Object.keys(inner.amounts).length > 0) amounts = inner.amounts;
  }
  const segments = rest.split(/[,;:]/);
  const useful = (part: string) => wordsOf(part).some((w) => !isNoiseWord(w));
  const segment = segments.find((part) => known(wordsOf(part)) || useful(part)) ?? segments[0];
  const cut = segment.split(/\s(?:such as|like|for|in|into|on|with|as|at|to|plus|per|för|från|till|i|med|att)\s/i)[0];
  const body = useful(cut) ? cut : segment;
  const both = body.split(/\s(?:and|och|&)\s/i);
  if (both.length > 1) {
    const each = both.map((part) => known(wordsOf(part)));
    // "scallion whites and pale greens"
    if (each[0] && !each[1]) return build(wordsOf(both[0]), amounts) ? [build(wordsOf(both[0]), amounts)!] : [];
    if (each.every(Boolean)) return both.flatMap((part, i) => build(wordsOf(part), i === 0 ? amounts : {}) ?? []);
  }
  const options = body.split(/\s(?:or|eller)\s|\//i);
  let words: string[] = wordsOf(options.find((part) => known(wordsOf(part))) ?? options[0]);
  if (options.length > 1 && !known(words)) {
    // "white or red miso paste", "morel or porcini mushrooms": the thing itself is only said once.
    const other: string[] = wordsOf(options[options.length - 1]);
    const last = [...words, other[other.length - 1]];
    if (known(last)) words = last;
    else if (words.length === 1 && other.length > 1) words = [...words, ...other.slice(1)];
  }
  const line = build(words, amounts);
  return line ? [line] : [];
}

/** Lines for the same thing added together, in the order they first came up. */
export function mergeLines(lines: ShoppingLine[]): ShoppingLine[] {
  const out = new Map<string, ShoppingLine>();
  for (const line of lines) {
    const have = out.get(line.key);
    if (!have) { out.set(line.key, { ...line, amounts: { ...line.amounts } }); continue; }
    for (const [unit, value] of Object.entries(line.amounts)) addAmount(have.amounts, unit as Unit, value);
  }
  return [...out.values()];
}

/** What's needed beyond what's there. Null when it's covered. An item with no amount covers any. */
export function shortfall(need: Amounts, there: Amounts | undefined): Amounts | null {
  if (!there) return need;
  if (Object.keys(there).length === 0) return null;
  const out: Amounts = {};
  for (const [unit, value] of Object.entries(need)) {
    const missing = value - (there[unit as Unit] ?? 0);
    // Weights and volumes are written rounded, so close enough is covered.
    if (missing > (unit === 'g' || unit === 'ml' ? Math.max(value * 0.12, 8) : 0.01)) out[unit as Unit] = missing;
  }
  return Object.keys(out).length > 0 ? out : null;
}

const round = (value: number, step: number) => String(Math.round(Math.max(value, step) / step) * step);
const COUNTED: Record<Exclude<Unit, 'g' | 'ml' | ''>, [string, string]> = {
  clove: ['clove', 'cloves'], can: ['can', 'cans'], bunch: ['bunch', 'bunches'], slice: ['slice', 'slices'], sprig: ['sprig', 'sprigs'],
  pack: ['pack', 'packs'], head: ['head', 'heads'], stick: ['stick', 'sticks'],
};

function amountPart(unit: Unit, value: number): string {
  if (unit === 'g') return value >= 995 ? `${Math.round(value / 100) / 10} kg` : `${round(value, value < 50 ? 5 : 10)} g`;
  if (unit === 'ml') {
    if (value >= 995) return `${Math.round(value / 100) / 10} l`;
    if (value >= 90) return `${Math.ceil(value / 50 - 0.1) / 2} dl`;
    if (value >= 15) return `${Math.round(value / 15)} tbsp`;
    return `${Math.max(1, Math.round(value / 5))} tsp`;
  }
  const n = Math.ceil(value - 0.01);
  return unit === '' ? String(n) : `${n} ${COUNTED[unit][n === 1 ? 0 : 1]}`;
}

export function amountText(amounts: Amounts): string {
  return Object.entries(amounts).map(([unit, value]) => amountPart(unit as Unit, value)).join(' + ');
}

/** How it's written on the shopping list: "Garlic, 5 cloves". Reads back to the same thing. */
export function listText(line: Pick<ShoppingLine, 'name' | 'amounts'>): string {
  const amount = amountText(line.amounts);
  return amount ? `${line.name}, ${amount}` : line.name;
}
