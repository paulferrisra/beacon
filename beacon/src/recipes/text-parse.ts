/**
 * Fork: read a recipe from pasted text without AI.
 * Finds an ingredients heading and a method heading (English or Swedish).
 * The first line is the name. Lines between the headings are ingredients,
 * lines after the method heading are steps (leading "1." etc. removed).
 */

const INGREDIENTS = /^(ingredients?|ingredienser|du behöver|för \d+ portioner|till \d+ portioner)\b[\s:]*$/i;
const METHOD = /^(method|directions|instructions|preparation|steps|how to make( it)?|gör så här|tillagning|instruktioner|så här gör du)\b[\s:]*$/i;
const SERVINGS = /\b(\d+)\s*(portioner|personer|servings?|people|pers\.?)\b|\b(serves|makes|yield:?)\s*(\d+)/i;
const STOP = /^(notes?|tips?|nutrition|näringsvärde|cooking notes|private notes)\b[\s:]*$/i;

const MINUTES = /\b(\d+)\s*(min|minutes|minuter)\b/i;
const HOURS = /\b(\d+)\s*(h|hr|hours?|timmar|timme)\b/i;

export interface TextDraft {
  name: string;
  servings?: string;
  totalMinutes?: number;
  ingredients: string[];
  steps: { text: string }[];
}

function tidy(line: string): string {
  return line.replace(/^[\s•·\-–*▢□☐◻️✓]+/, '').replace(/\s+/g, ' ').trim();
}

export function parseRecipeText(raw: string): TextDraft | null {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 3) return null;
  const ingIndex = lines.findIndex((line) => INGREDIENTS.test(line));
  const methodIndex = lines.findIndex((line, i) => i > ingIndex && METHOD.test(line));
  if (ingIndex < 0 || methodIndex < 0) return null;
  const name = tidy(lines.slice(0, ingIndex).find((line) => line.length > 2 && line.length < 120) ?? '');
  const servingsMatch = raw.match(SERVINGS);
  const ingredients = lines.slice(ingIndex + 1, methodIndex).map(tidy).filter(Boolean);
  const steps: { text: string }[] = [];
  for (const line of lines.slice(methodIndex + 1)) {
    if (STOP.test(line)) break;
    const text = tidy(line.replace(/^(step\s*)?\d+[.):]?\s+/i, ''));
    // "Step 1" on its own line.
    if (!text || /^(step|steg)\s*\d+$/i.test(text)) continue;
    steps.push({ text });
  }
  if (!name || ingredients.length === 0 || steps.length === 0) return null;
  // Time only from the lines above the ingredients, not "cook 5 minutes" in a step.
  const header = lines.slice(0, ingIndex).join(' ');
  const minutes = (Number(header.match(HOURS)?.[1] ?? 0) * 60) + Number(header.match(MINUTES)?.[1] ?? 0);
  return {
    ...(minutes > 0 ? { totalMinutes: minutes } : {}),
    name,
    servings: servingsMatch ? servingsMatch[0] : undefined,
    ingredients,
    steps,
  };
}
