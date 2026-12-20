/**
 * Fork: find cooking times in a recipe step ("20 minutes", "1½ hours",
 * "20–25 min", "1 timme och 15 minuter") so each can start a timer with
 * one tap. A range starts at its lower end, so you check early. Anything
 * under a minute is left out: too short for a timer.
 */

export interface StepTime {
  /** Where the phrase starts in the step text. */
  index: number;
  /** The phrase as written, e.g. "20–25 minutes". */
  text: string;
  /** Timer length in ms (the lower end of a range). */
  ms: number;
}

const MIN_MS = 60 * 1000;
const MAX_MS = 24 * 60 * 60 * 1000;

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60,
  en: 1, ett: 1, två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10,
  tolv: 12, femton: 15, tjugo: 20, trettio: 30, fyrtio: 40, sextio: 60,
  'half a': 0.5, 'half an': 0.5, 'a half': 0.5, 'en halv': 0.5,
};

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

// Longest words first so "forty-five" wins over "forty" and "half an" over "an".
const WORD_RE = Object.keys(WORDS).sort((a, b) => b.length - a.length).map((w) => w.replace(/\s+/g, '\\s+')).join('|');
const NUM = String.raw`(?:\d+\s+\d\/\d|\d\/\d|\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔]|${WORD_RE})`;
const UNIT = String.raw`(?:hours?|hrs?|h|minutes?|mins?|seconds?|secs?|timmar|timme|tim|minuter|minut|min|sekunder|sekund|sek)`;
const DASH = String.raw`(?:-|–|—|to|or|till|eller)`;
const PHRASE = new RegExp(
  String.raw`(?<![\p{L}\d.,/])(${NUM})(?:\s*${DASH}\s*(${NUM}))?(?:\s*-\s*|\s+(?:more|extra|longer)\s+|\s*)(${UNIT})(?![\p{L}\d])`
    + String.raw`|(?<![\p{L}])((?:en\s+)?halvtimm[ea])(?![\p{L}])`,
  'giu',
);
const JOIN = /^\s*(?:,|and|och|&|\+)?\s*$/i;
const RANGE_GAP = new RegExp(String.raw`^\s*${DASH}\s*$`, 'i');

function parseNumber(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (text in WORDS) return WORDS[text];
  let m = text.match(/^(\d+) (\d)\/(\d)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = text.match(/^(\d)\/(\d)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  m = text.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔])?$/);
  if (!m || (!m[1] && !m[2])) return null;
  return (m[1] ? Number(m[1].replace(',', '.')) : 0) + (m[2] ? FRACTIONS[m[2]] : 0);
}

function unitMs(raw: string): number {
  const unit = raw.toLowerCase();
  if (/^(h|hr|hrs|hour|hours|tim|timme|timmar)$/.test(unit)) return 3_600_000;
  if (/^(sec|secs|second|seconds|sek|sekund|sekunder)$/.test(unit)) return 1000;
  return 60_000;
}

interface Hit extends StepTime { unit: number; range: boolean }

/** Every timeable phrase in the step, in order. Phrases over 24 hours are left out. */
export function findStepTimes(text: string): StepTime[] {
  const hits: Hit[] = [];
  for (const m of text.matchAll(PHRASE)) {
    if (m[4]) {
      hits.push({ index: m.index!, text: m[0], ms: 30 * 60_000, unit: 60_000, range: false });
      continue;
    }
    const a = parseNumber(m[1]);
    const b = m[2] != null ? parseNumber(m[2]) : null;
    if (a == null || (m[2] != null && b == null)) continue;
    const unit = unitMs(m[3]);
    // "a second baking sheet" is not a timer: seconds need a digit.
    if (unit === 1000 && !/\d|[½¼¾⅓⅔]/.test(m[1])) continue;
    const low = b != null ? Math.min(a, b) : a;
    hits.push({ index: m.index!, text: m[0], ms: Math.round(low * unit), unit, range: b != null });
  }

  // "1 hour 15 minutes" is one time; "20 minutes to 1 hour" is a range.
  const merged: Hit[] = [];
  for (const hit of hits) {
    const prev = merged[merged.length - 1];
    const gap = prev ? text.slice(prev.index + prev.text.length, hit.index) : '';
    if (prev && !prev.range && !hit.range && prev.unit > hit.unit && JOIN.test(gap)) {
      prev.text = text.slice(prev.index, hit.index + hit.text.length);
      prev.ms += hit.ms;
      prev.unit = hit.unit;
    } else if (prev && RANGE_GAP.test(gap)) {
      prev.text = text.slice(prev.index, hit.index + hit.text.length);
      prev.ms = Math.min(prev.ms, hit.ms);
      prev.range = true;
    } else {
      merged.push({ ...hit });
    }
  }

  return merged
    .filter((hit) => hit.ms >= MIN_MS && hit.ms <= MAX_MS)
    .map(({ index, text: phrase, ms }) => ({ index, text: phrase, ms }));
}
