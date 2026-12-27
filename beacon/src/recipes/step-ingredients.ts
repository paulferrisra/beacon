/**
 * Fork: which ingredient lines a step uses, worked out from the words.
 * Each line is boiled down to the thing itself ("2 medium cloves garlic,
 * minced" → garlic; "toasted sesame oil" → oil, called sesame), then looked
 * for in the step. The most specific name wins, so "red pepper flakes" isn't
 * black pepper, and "tomato paste" isn't the tomatoes. When unsure it leaves
 * a line out.
 */
import { isHeading, type RecipeStep } from './model';

const words = (list: string) => new Set(list.trim().split(/\s+/));

/** Amounts, sizes and preparation: never part of the name. Stemmed. */
const NOISE = words(`
  a an the of about approx few some more each x plus extra optional needed
  g gram kg ml l dl cl oz ounce lb pound cup tbsp tablespoon tsp teaspoon quart pint inch cm
  pinch handful dash splash knob drop can tin jar pack package packet bag block bunch head clove rib stalk sprig stem slice piece strip
  small medium large big thick thin short long wide tubular mixed heaped level packed rounded
  fresh freshly dried dry frozen canned tinned ripe raw cooked uncooked whole half quarter baby organic soft tender firm silken
  chopped finely coarsely roughly thinly thickly minced grated sliced diced cubed crushed ground peeled cracked shredded torn smashed
  halved quartered trimmed rinsed drained washed scrubbed seeded pitted toasted roasted melted softened beaten warm cold hot boiling
  steamed slivered removed separated divided cut unsalted salted kosher sea flaky fine coarse virgin light low sodium reduced fat full
  or and up into on loosely picked mini skinned ridged smooth unsweetened natural squeezed other
  boneless skinless bone skin crusty rustic good quality store bought homemade garnish serving taste zest stoned
  st krm msk tsk hekto liter burk förp paket näve nypa klyfta skiva bit kruka knippe
  färsk torkad fryst hackad finhackad riven skivad strimlad krossad malen skalad stor liten små mellanstor ca cirka lite till och
`);
/** An amount, size or preparation word, in either language. Exported for the shopping draft. */
export function isNoiseWord(word: string): boolean {
  return NOISE.has(word) || NOISE.has(stem(word, false));
}
/** Colours tell two onions apart, but "onion" alone still means either. */
const COLOURS = words('red green yellow white black brown dark purple golden röd grön gul vit svart');
/** Says little alone: "sauce" is usually the one being made. Needs its first name. */
const NEEDS_NAME = words('sauce paste powder flake juice seed leaf cap cube stick mixture dressing broth starch');
/** "basil leaves" → basil; "miso paste" → miso; "shiitake mushrooms" → shiitake. */
const DROPPABLE = words('leaf seed breast thigh fillet breadcrumb floret wedge cube cap flake sauce paste mushroom cheese stick pod root bulb kernel');
const NOT_ALONE = words('tomato cream button stock vegetable chicken beef bean lime soy fish hot chilli');
/** "tomato juice" or "mushroom broth" is something else, made along the way. */
const MADE_FROM = words('sauce paste powder juice mixture broth stock liquid water oil soup stew dressing milk flake puree seed');
const CITRUS = words('lemon lime orange grapefruit citron apelsin');
/** A bare "oil" or "pepper" isn't one of these. */
const NAMED_ONLY: Record<string, Set<string>> = {
  oil: words('sesame chilli truffle'),
  pepper: words('red green yellow orange bell sichuan szechuan cayenne'),
};
const GROUPS: Record<string, Set<string>> = {
  spice: words('cumin cinnamon cardamom turmeric paprika coriander allspice nutmeg clove cayenne masala fenugreek sumac saffron powder kummin kanel kardemumma gurkmeja'),
  pasta: words('spaghetti penne rigatoni ziti ditalini bucatini linguine fettuccine tagliatelle pappardelle macaroni fusilli farfalle orecchiette'),
  cheese: words('parmesan pecorino cheddar feta mozzarella ricotta gruyere halloumi gouda'),
  herb: words('basil parsley cilantro coriander dill mint chive thyme oregano rosemary sage tarragon persilja koriander basilika mynta timjan'),
};
GROUPS['krydda'] = GROUPS.spice;
GROUPS['ört'] = GROUPS.herb;

const SWEDISH = /(^|\s)(och|tillsätt|msk|tsk|krm|rör|blanda|stek|koka)(?=\s|$)/i;
const SWEDISH_ENDING = /(?:orna|arna|erna|or|ar|er|en|et|na|n|a)$/;

/** Exported for the shopping draft, which names ingredients too. */
export function stem(raw: string, swedish: boolean): string {
  let w = raw;
  if (/^chil(?:l?i(?:es|s)?|es?)$/.test(w)) return 'chilli';
  if (w === 'leaves') return 'leaf';
  if (w === 'halves') return 'half';
  if (swedish) {
    if (NOISE.has(w)) return w;
    const cut = w.replace(SWEDISH_ENDING, '');
    // Noise words keep the form they're listed in.
    for (const form of [cut, `${cut}a`]) if (NOISE.has(form)) return form;
    return cut.length >= 3 ? cut : w;
  }
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (/(?:o|sh|ch|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 2 && /[^su]s$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** Words in order; punctuation becomes "," so a name can't run across it. */
function tokens(text: string, swedish: boolean): string[] {
  return (text.toLowerCase().normalize('NFC').replace(/\bbread crumb/g, 'breadcrumb').match(/\p{L}+|[,.;:()]/gu) ?? [])
    .map((w) => (/^\p{L}/u.test(w) ? stem(w, swedish) : ','));
}

interface Name {
  line: number;
  head: string;
  /** Words before the head: "sesame" in "sesame oil". */
  first: string[];
  /** A shortened name ("basil" for "basil leaves"), used only if nothing else fits. */
  short?: boolean;
}

function namesOf(raw: string, line: number, swedish: boolean): Name[] {
  const plain = raw.replace(/\([^)]*\)/g, ' ')
    .replace(/\band\/or\b/gi, 'or')
    // "2 to 3 cloves" is an amount, "corn- or potato starch" is two starches.
    .replace(/([\d¼½¾⅓⅔⅛])\s*(?:to|or|till|eller|[-–])\s*(?=[\d¼½¾⅓⅔⅛])/gi, '$1 ')
    .replace(/(\p{L}+)-\s+(or|and|eller|och)\s+(\p{L}+)\s+(\p{L}+)/giu, '$1$4 $2 $3 $4')
    .replace(/\bjuice from\b/gi, 'juice of');
  // "Minced chives, basil, or parsley"
  const isList = !/^\s*[\d¼½¾⅓⅔⅛]/.test(plain) && /,\s*(?:and|or|och|eller)\s/i.test(plain) && !/\ssuch as\s/i.test(plain);
  const segments = plain.split(',');
  const useful = (part: string) => tokens(part, swedish).some((w) => w !== ',' && !NOISE.has(w));
  // The name comes before the first comma, unless that's only "1 pound short".
  const chosen = isList ? segments : [segments.find(useful) ?? ''];
  const names: Name[] = [];
  for (const segment of chosen) {
    const body = segment.split(/\s(?:such as|like|for|from|in|into|on|with|as|at|to|plus|dissolved|per|för|från|i|med|att)\s/i).find(useful) ?? '';
    for (const option of body.split(/\s(?:and|or|och|eller)\s|\/|&/i)) {
      // "Juice of 1 lemon", "a block of soft tofu": the thing comes after "of".
      const thing = option.split(/\sof\s/i).pop() ?? '';
      const all = tokens(thing, swedish).filter((w) => w !== ',');
      let kept = all.filter((w) => !NOISE.has(w));
      // "1 teaspoon ground cloves": the last word is the spice after all.
      if (kept.length === 0 && all[all.length - 1] === 'clove') kept = ['clove'];
      if (kept[kept.length - 1] === 'juice' && CITRUS.has(kept[kept.length - 2])) kept = kept.slice(0, -1);
      if (kept.length === 0) continue;
      const head = kept[kept.length - 1];
      const first = kept.slice(0, -1);
      if (head === 'pepper' && first[first.length - 1] === 'black') first.pop();
      if (head === 'mix') continue;
      names.push({ line, head, first });
      const before = first[first.length - 1];
      if (before && DROPPABLE.has(head) && !NOT_ALONE.has(before) && !COLOURS.has(before)) {
        names.push({ line, head: before, first: first.slice(0, -1), short: head !== 'leaf' || CITRUS.has(before) });
      }
    }
  }
  return names;
}

/** The names a word in the step could mean: the closest match, or several when they tie. */
function bestFor(names: Name[], step: string[], at: number, heads: { has(word: string): boolean }): { picked: Name[]; from: number } {
  const known = new Set(names.flatMap((n) => n.first));
  const said = new Set<string>();
  let from = at;
  let joined = false;
  for (let i = at - 1; i >= 0; i -= 1) {
    if (known.has(step[i])) {
      said.add(step[i]);
      from = i;
    } else if (/^(?:and|or|och|eller)$/.test(step[i]) && said.size > 0 && known.has(step[i - 1]) && !heads.has(step[i - 1])) joined = true;
    else break;
  }
  const scored = names.map((name) => ({
    name,
    hits: name.first.filter((w) => said.has(w)).length,
    missing: name.first.filter((w) => !said.has(w) && !COLOURS.has(w)).length,
  }));
  const top = Math.max(...scored.map((s) => s.hits));
  if (top > 0) {
    // "sweet and smoked paprika" is both.
    if (joined) return { picked: scored.filter((s) => s.hits > 0).map((s) => s.name), from };
    const best = scored.filter((s) => s.hits === top);
    const close = best.some((s) => !s.name.short) ? best.filter((s) => !s.name.short) : best;
    const least = Math.min(...close.map((s) => s.missing));
    return { picked: close.filter((s) => s.missing === least).map((s) => s.name), from };
  }
  let bare = scored.filter(({ name }) => !(NEEDS_NAME.has(name.head) && name.first.length > 0));
  const ordinary = bare.filter(({ name }) => !name.first.some((w) => NAMED_ONLY[name.head]?.has(w)));
  if (ordinary.length > 0 || names[0].head === 'oil') bare = ordinary;
  const full = bare.filter((s) => !s.name.short);
  if (full.length > 0) bare = full;
  const least = Math.min(...bare.map((s) => s.missing));
  // Plain "butter" is the butter, not the peanut butter.
  return { picked: bare.filter((s) => least > 0 || s.missing === 0).map((s) => s.name), from };
}

/** For each step, the indexes of the ingredient lines it mentions. */
export function matchStepIngredients(ingredients: string[], steps: RecipeStep[]): Set<number>[] {
  const swedish = SWEDISH.test([...ingredients, ...steps.map((s) => s.text)].join(' '));
  const part: string[] = [];
  let heading = '';
  const names = ingredients.flatMap((line, i) => {
    if (isHeading(line)) heading = line;
    part[i] = heading;
    return isHeading(line) ? [] : namesOf(line, i, swedish);
  });
  const byHead = new Map<string, Name[]>();
  names.forEach((name) => byHead.set(name.head, [...(byHead.get(name.head) ?? []), name]));
  const partWords = (text: string) => tokens(text, swedish).filter((w) => w !== ',' && w !== 'for' && !NOISE.has(w));
  const usedBefore = new Set<number>();

  return steps.map((step) => {
    const said = tokens(step.text, swedish);
    // The part of the recipe: its heading, or "For the chutney: …" in the step itself.
    const section = new Set(partWords(step.section ?? step.text.match(/^([^.:]{3,40}):/)?.[1] ?? ''));
    const found = new Set<number>();
    const taken = new Set<number>();
    const hits = said
      .map((word, at) => ({ at, ...(byHead.has(word) ? bestFor(byHead.get(word)!, said, at, byHead) : { picked: [], from: at }) }))
      .filter((hit) => hit.picked.length > 0)
      // Longest first, so "red pepper flakes" claims its "pepper".
      .sort((a, b) => (b.at - b.from) - (a.at - a.from));
    for (const { at, from, picked } of hits) {
      if (taken.has(at)) continue;
      const next = said[at + 1];
      const citrusJuice = next === 'juice' && CITRUS.has(said[at]);
      if (next === 'mixture') {
        // "the soy sauce mixture" was made in an earlier step.
        if (picked.every((n) => usedBefore.has(n.line))) continue;
      } else if (next && MADE_FROM.has(next) && !citrusJuice) continue;
      for (let i = from; i <= at; i += 1) taken.add(i);
      // Garlic in both the sauce and the stew: keep to this step's part.
      const here = section.size > 0 ? picked.filter((n) => partWords(part[n.line]).some((w) => section.has(w))) : [];
      (here.length > 0 ? here : picked).forEach((n) => found.add(n.line));
    }
    // "Add all the dressing ingredients"
    const whole = step.text.match(/\ball (?:of )?the (\p{L}+) ingredients\b/iu)?.[1];
    if (whole) {
      const [wanted] = partWords(whole);
      names.filter((n) => partWords(part[n.line]).includes(wanted)).forEach((n) => found.add(n.line));
    }
    // "Stir in the spices": the ones not used yet. Pasta by any name can come up again.
    for (const [group, members] of Object.entries(GROUPS)) {
      const named = said.some((word, i) => word === group && !(MADE_FROM.has(said[i + 1]) || said[i + 1] === 'cooking'));
      if (!named || byHead.has(group)) continue;
      const fresh = (n: Name) => /\b(?:fresh|leaves|sprigs|färsk)\b/i.test(ingredients[n.line]);
      names
        .filter((n) => members.has(n.head) && !(members === GROUPS.spice && fresh(n)))
        .filter((n) => group === 'pasta' || group === 'cheese' || !usedBefore.has(n.line))
        .forEach((n) => found.add(n.line));
    }
    found.forEach((line) => usedBefore.add(line));
    return found;
  });
}
