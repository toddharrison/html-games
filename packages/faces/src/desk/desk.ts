// The face desk's model (`FaceDesk`), with no DOM in it, so it is tested in Node: the face on the desk (a recipe, a
// state, a view, a light), the controls the game's set gives for it with what the fit rule allows and refuses, what
// keeps the face from being whole, a recipe to the page's address and to text and back, a seed's person and a row of
// a dozen from it (one taken from the row leaves the row as it is), whose face is shown, and the colours' steps
// changed on the desk. A ramp is changed in the game's set in place (as the sound desk
// changes its tables), so the game's own drawing paints with it; every change gives the desk a fresh recipe object,
// so a game that keeps a person by their recipe makes them again.

import { headOf, type Recipe, refused, type RGB } from '../index.ts';
import type { FaceDeskContent, Look } from './content.ts';

/** One choice on a control: whether the face has it, and the fit rule's words against it on this face (none: allowed). */
export interface Choice {
  id: string;
  on: boolean;
  refused: string[];
}

/** What the page shows a control for, all from the game's set and the face on the desk. */
export interface Controls {
  /** A row a kind, the build first; a kind but the build may have none (no choice `on`). Not the marks. */
  parts: { kind: string; choices: Choice[] }[];
  /** The marks' kind, any number on. */
  marks: { kind: string; choices: Choice[] };
  /** A row a colour, a choice a ramp. */
  colours: { colour: string; choices: Choice[] }[];
  /** The build's measures, by their names: what it allows, what the pick draws from, and the face's value. */
  measures: { name: string; range: readonly [number, number]; pick?: readonly [number, number]; value: number }[];
}

/** The desk's two views of its own, beside the game's lights. */
export const PAINT = 'paint';
export const RELIEF = 'relief';

/** How many people the row shows to click through: the seed's own, then the seeds after it. */
export const DOZEN = 12;

const copy = (r: Recipe): Recipe => JSON.parse(JSON.stringify(r)) as Recipe;

/** `recipe` with `id` of `kind` (null: none of it); its parts in the set's order. A new build keeps the measures it has, at 0 where unset. */
function withPart(content: FaceDeskContent, recipe: Recipe, kind: string, id: string | null): Recipe {
  const { kinds, marks } = content.set;
  const parts: Record<string, string> = {};
  for (const k of [...kinds, ...Object.keys(recipe.parts)]) {
    const v = k === kind ? id : recipe.parts[k];
    if (k !== marks && v !== null && v !== undefined && !(k in parts)) parts[k] = v;
  }
  const next: Recipe = { parts, marks: [...recipe.marks], colours: { ...recipe.colours } };
  if (kind !== kinds[0]) {
    if (recipe.measures) next.measures = { ...recipe.measures };
    return next;
  }
  const names = Object.keys(content.set.parts[kinds[0]!]?.[id ?? '']?.measures ?? {});
  if (names.length) next.measures = Object.fromEntries(names.map((n) => [n, recipe.measures?.[n] ?? 0]));
  return next;
}

/** `recipe` with mark `id` on or off, its marks in the set's order (one the set hasn't, last). */
function withMark(content: FaceDeskContent, recipe: Recipe, id: string, on: boolean): Recipe {
  const all = Object.keys(content.set.parts[content.set.marks] ?? {});
  const want = on ? [...recipe.marks, id] : recipe.marks.filter((m) => m !== id);
  const marks = [...all.filter((m) => want.includes(m)), ...want.filter((m, i) => !all.includes(m) && want.indexOf(m) === i)];
  return { ...copy(recipe), marks };
}

/** The words in `after` that aren't in `before`. */
const added = (before: string[], after: string[]) => after.filter((w) => !before.includes(w));

/**
 * The page's address for a recipe (what follows the `#`): `part.<kind>=<id>` for each part, `mark=<id>` for each mark,
 * `colour.<colour>=<ramp>`, `measure.<name>=<steps>`, in the recipe's own order; `measures` alone for a recipe that
 * has measures but none set.
 */
export function toAddress(recipe: Recipe): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(recipe.parts)) q.append(`part.${k}`, v);
  for (const m of recipe.marks) q.append('mark', m);
  for (const [k, v] of Object.entries(recipe.colours)) q.append(`colour.${k}`, v);
  const measures = Object.entries(recipe.measures ?? {});
  for (const [k, v] of measures) q.append(`measure.${k}`, String(v));
  if (recipe.measures && !measures.length) q.append('measures', '');
  return q.toString();
}

/** The recipe in a page's address (`toAddress`, with or without the `#`), or null when it names no part. */
export function fromAddress(address: string): Recipe | null {
  const q = new URLSearchParams(address.replace(/^#/, ''));
  const recipe: Recipe = { parts: {}, marks: [], colours: {} };
  let any = false;
  for (const [k, v] of q) {
    const [what, ...rest] = k.split('.');
    const name = rest.join('.');
    if (what === 'part' && name) {
      recipe.parts[name] = v;
      any = true;
    } else if (what === 'mark' && !name) recipe.marks.push(v);
    else if (what === 'colour' && name) recipe.colours[name] = v;
    else if ((what === 'measure' && name && v.trim() !== '' && Number.isFinite(Number(v))) || (what === 'measures' && !name)) {
      recipe.measures ??= {};
      if (name) recipe.measures[name] = Number(v);
    }
  }
  return any ? recipe : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const allOf = (v: unknown, kind: 'string' | 'number') => isRecord(v) && Object.values(v).every((x) => typeof x === kind);

/** A recipe's text to copy: its JSON. */
export const recipeText = (recipe: Recipe): string => JSON.stringify(recipe);

/** A recipe from pasted text (its JSON, or a desk's link or address), or the words for what is wrong with it. */
export function readRecipe(text: string): Recipe | string {
  const t = text.trim();
  if (!t.startsWith('{')) return (t.includes('#') ? fromAddress(t.slice(t.indexOf('#'))) : fromAddress(t)) ?? 'not a recipe: neither its text nor a desk link';
  let v: unknown;
  try {
    v = JSON.parse(t);
  } catch {
    return "not a recipe: it isn't JSON";
  }
  if (!isRecord(v) || !allOf(v.parts, 'string')) return 'not a recipe: no parts, each a kind and an id';
  if (!Array.isArray(v.marks) || !v.marks.every((m) => typeof m === 'string')) return 'not a recipe: no marks (a list of ids, empty for none)';
  if (!allOf(v.colours, 'string')) return 'not a recipe: no colours, each a colour and a ramp';
  if (v.measures !== undefined && !allOf(v.measures, 'number')) return 'not a recipe: its measures are not each a number';
  return copy(v as Recipe);
}

/** A ramp as the text a game's content holds one: its steps by character, each `[r, g, b]` in whole numbers 0 to 255. */
export function rampText(steps: Record<string, RGB>): string {
  return `{ ${Object.entries(steps)
    .map(([s, c]) => `${JSON.stringify(s)}: [${c.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(', ')}]`)
    .join(', ')} }`;
}

/** A ramp's steps from text (`rampText`'s), or the words for what is wrong with it. */
export function readRamp(text: string): Record<string, RGB> | string {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return "not a ramp: it isn't JSON";
  }
  if (!isRecord(v) || !Object.keys(v).length) return 'not a ramp: no steps';
  for (const [s, c] of Object.entries(v)) {
    if (!Array.isArray(c) || c.length !== 3 || !c.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)) return `not a ramp: step ${s} is not three whole numbers 0 to 255`;
  }
  return v as Record<string, RGB>;
}

/** The `n` seeds after `seed`: its last whole number counted up, or 1 to `n` put after it. */
export function nextSeeds(seed: string, n = DOZEN): string[] {
  const m = /^(.*?)(\d+)$/.exec(seed);
  return Array.from({ length: n }, (_, k) => (m ? `${m[1]}${BigInt(m[2]!) + BigInt(k + 1)}` : `${seed}${k + 1}`));
}

/** The relief alone, as a picture: each pixel of the face grey by how far it stands out, nearest white; clear where there is none. */
export function reliefPicture(height: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(height.length * 4);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of height) if (v > 0) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
  height.forEach((v, i) => {
    if (v <= 0) return;
    const g = 40 + Math.round((215 * (v - lo)) / (hi - lo || 1));
    out.set([g, g, g, 255], i * 4);
  });
  return out;
}

/** The colours changed on the desk: by colour and ramp, the whole ramp as it now is. */
export type Edits = Record<string, Record<string, Record<string, RGB>>>;

/** The face desk: what is on it, and every change the page makes. */
export class FaceDesk {
  readonly content: FaceDeskContent;
  /** The face on the desk. Never changed in place: each change is a new object. */
  recipe: Recipe;
  /** The seed last typed or rolled: the row is its person and the seeds after it. */
  seed = '1';
  /** The seed whose person was last put on the desk: `seed`'s, or one taken from the row. */
  private from = '1';
  /** An option's id for each of the game's state axes. */
  state: Record<string, string>;
  /** `PAINT`, `RELIEF`, or one of the game's lights. */
  view: string;
  /** The light: degrees round the face (0 in front, -90 the picture's left), and how far. */
  around = -45;
  far: number;
  /** Held still, or moving as in the game. */
  still = false;
  /** The ramps as the game's set had them when the desk opened. */
  private readonly given: Edits;
  private dozenOf: { key: string; people: { seed: string; recipe: Recipe; rgba: Uint8ClampedArray }[] } | null = null;
  /** Counted up at each change of a colour, so what was painted before is painted again. */
  private painted = 0;

  constructor(content: FaceDeskContent) {
    this.content = content;
    this.given = JSON.parse(JSON.stringify(content.set.ramps)) as Edits;
    this.recipe = copy(content.people[0]?.recipe ?? content.personFrom(this.seed));
    this.state = Object.fromEntries(content.states.map((s) => [s.id, s.options[0]?.id ?? '']));
    this.view = content.lights[0]?.id ?? PAINT;
    this.far = content.far.start;
  }

  /** The controls for the face on the desk: one for each kind, the marks, each colour, and each of the build's measures. */
  controls(): Controls {
    const { set } = this.content;
    const r = this.recipe;
    const [first] = set.kinds;
    const parts = set.kinds
      .filter((k) => k !== set.marks)
      .map((kind) => {
        const before = kind === first ? [] : refused(set, withPart(this.content, r, kind, null));
        const choices = Object.keys(set.parts[kind] ?? {}).map((id) => ({
          id,
          on: r.parts[kind] === id,
          refused: kind === first ? [] : added(before, refused(set, withPart(this.content, r, kind, id))),
        }));
        return { kind, choices };
      });
    const marks = Object.keys(set.parts[set.marks] ?? {}).map((id) => {
      const without = refused(set, withMark(this.content, r, id, false));
      return { id, on: r.marks.includes(id), refused: added(without, refused(set, withMark(this.content, r, id, true))) };
    });
    const colours = Object.entries(set.ramps).map(([colour, ramps]) => ({ colour, choices: Object.keys(ramps).map((id) => ({ id, on: r.colours[colour] === id, refused: [] })) }));
    const build = set.parts[first!]?.[r.parts[first!] ?? ''];
    const measures = Object.entries(build?.measures ?? {}).map(([name, m]) => ({ name, range: m.range, ...(m.pick ? { pick: m.pick } : {}), value: r.measures?.[name] ?? 0 }));
    return { parts, marks: { kind: set.marks, choices: marks }, colours, measures };
  }

  /** What the fit rule refuses in the face on the desk, and what keeps it from being whole: each in plain words, empty for none. */
  verdict(): { refused: string[]; faults: string[] } {
    return { refused: refused(this.content.set, this.recipe), faults: headOf(this.content.set, this.recipe).faults };
  }

  /**
   * Whose face is shown, exactly as they are, to be marked: one of the game's people (their id), and the seed whose
   * person was last put on the desk; each null once the face is no longer theirs.
   */
  shown(): { person: string | null; seed: string | null } {
    const text = recipeText(this.recipe);
    return {
      person: this.content.people.find((p) => recipeText(p.recipe) === text)?.id ?? null,
      seed: recipeText(this.content.personFrom(this.from)) === text ? this.from : null,
    };
  }

  /** Whose face it is, in words: one of the game's people, the seed's person, or neither. */
  who(): string {
    const { person, seed } = this.shown();
    const named = this.content.people.find((p) => p.id === person);
    if (named) return named.label;
    return seed !== null ? `the person from seed "${seed}"` : `a face of the desk's own (none of the people, nor seed "${this.from}"'s person)`;
  }

  /** The face on the desk at `t` (ms) in its view: RGBA, the set's size. */
  picture(t: number): Uint8ClampedArray {
    const look: Look = { recipe: this.recipe, state: this.state, t, still: this.still };
    if (this.view === PAINT) return this.content.paint(look);
    if (this.view === RELIEF) return reliefPicture(this.content.height(look));
    return this.content.lit(look, { kind: this.view, around: this.around, far: this.far });
  }

  /** The row: the seed's person and the next seeds' (`DOZEN` in all), painted still in the first of each state. */
  dozen(): { seed: string; recipe: Recipe; rgba: Uint8ClampedArray }[] {
    const key = `${this.seed}/${this.painted}`;
    if (this.dozenOf?.key !== key) {
      const state = Object.fromEntries(this.content.states.map((s) => [s.id, s.options[0]?.id ?? '']));
      const people = [this.seed, ...nextSeeds(this.seed, DOZEN - 1)].map((seed) => {
        const recipe = this.content.personFrom(seed);
        return { seed, recipe, rgba: this.content.paint({ recipe, state, t: 0, still: true }) };
      });
      this.dozenOf = { key, people };
    }
    return this.dozenOf.people;
  }

  /** Chooses `id` of `kind` (null: none), allowed by the rule or not; not a mark (`mark`). */
  choose(kind: string, id: string | null): void {
    this.recipe = withPart(this.content, this.recipe, kind, id);
  }

  mark(id: string, on: boolean): void {
    this.recipe = withMark(this.content, this.recipe, id, on);
  }

  colour(colour: string, ramp: string): void {
    this.recipe = { ...copy(this.recipe), colours: { ...this.recipe.colours, [colour]: ramp } };
  }

  measure(name: string, steps: number): void {
    this.recipe = { ...copy(this.recipe), measures: { ...this.recipe.measures, [name]: steps } };
  }

  /** One of the game's people, by id. */
  person(id: string): void {
    const p = this.content.people.find((q) => q.id === id);
    if (p) this.recipe = copy(p.recipe);
  }

  /** A seed's person, typed or rolled: the row is drawn from it. */
  fromSeed(seed: string): void {
    this.seed = seed;
    this.fromRow(seed);
  }

  /** A seed's person taken from the row: the row and `seed` stay as they are. */
  fromRow(seed: string): void {
    this.from = seed;
    this.recipe = copy(this.content.personFrom(seed));
  }

  /** The page's address for the face on the desk. */
  address(): string {
    return toAddress(this.recipe);
  }

  /** The face an address names; false (nothing changed) when it names none. */
  goTo(address: string): boolean {
    const r = fromAddress(address);
    if (r) this.recipe = r;
    return !!r;
  }

  /** The face on the desk as text to copy. */
  text(): string {
    return recipeText(this.recipe);
  }

  /** The face pasted text names; the words for what is wrong when it names none (nothing changed). */
  paste(text: string): string | null {
    const r = readRecipe(text);
    if (typeof r === 'string') return r;
    this.recipe = r;
    return null;
  }

  /** The ramp the face has of `colour` (its id, absent if it has none or one the set hasn't), its steps now, and which differ from the game's. */
  ramp(colour: string): { id: string; steps: Record<string, RGB>; changed: string[] } | null {
    const id = this.recipe.colours[colour];
    const steps = id === undefined ? undefined : this.content.set.ramps[colour]?.[id];
    if (!id || !steps) return null;
    const was = this.given[colour]?.[id] ?? {};
    const changed = [...new Set([...Object.keys(steps), ...Object.keys(was)])].filter((s) => JSON.stringify(steps[s]) !== JSON.stringify(was[s]));
    return { id, steps, changed };
  }

  /** Sets one step of the face's ramp of `colour` in the game's set, in whole numbers. */
  setStep(colour: string, step: string, rgb: RGB): void {
    const r = this.ramp(colour);
    if (r) this.setRamp(colour, r.id, { ...r.steps, [step]: rgb.map((v) => Math.round(Math.min(255, Math.max(0, v)))) });
  }

  /** The face's ramp of `colour` as text to copy (`rampText`). */
  rampText(colour: string): string {
    return rampText(this.ramp(colour)?.steps ?? {});
  }

  /** The face's ramp of `colour` from pasted text, every step as the text has it; the words for what is wrong (nothing changed). */
  pasteRamp(colour: string, text: string): string | null {
    const r = this.ramp(colour);
    if (!r) return `the face has no ramp of ${colour}`;
    const steps = readRamp(text);
    if (typeof steps === 'string') return steps;
    this.setRamp(colour, r.id, steps);
    return null;
  }

  /** The face's ramp of `colour` as the game has it. */
  putBack(colour: string): void {
    const id = this.recipe.colours[colour];
    const was = id === undefined ? undefined : this.given[colour]?.[id];
    if (id && was) this.setRamp(colour, id, JSON.parse(JSON.stringify(was)) as Record<string, RGB>);
  }

  /** Every ramp changed on the desk, whole, to keep (`takeEdits`). */
  edits(): Edits {
    const out: Edits = {};
    for (const [colour, ramps] of Object.entries(this.content.set.ramps)) {
      for (const [id, steps] of Object.entries(ramps)) {
        if (JSON.stringify(steps) !== JSON.stringify(this.given[colour]?.[id])) (out[colour] ??= {})[id] = steps;
      }
    }
    return out;
  }

  /** Puts kept edits back on the set: only ramps the game still has, every step well formed. */
  takeEdits(edits: unknown): void {
    if (!isRecord(edits)) return;
    for (const [colour, ramps] of Object.entries(edits)) {
      if (!isRecord(ramps)) continue;
      for (const [id, steps] of Object.entries(ramps)) {
        const read = readRamp(JSON.stringify(steps));
        if (this.content.set.ramps[colour]?.[id] && typeof read !== 'string') this.setRamp(colour, id, read);
      }
    }
  }

  private setRamp(colour: string, id: string, steps: Record<string, RGB>): void {
    this.content.set.ramps[colour]![id] = steps;
    this.painted++;
    this.recipe = copy(this.recipe);
  }
}
