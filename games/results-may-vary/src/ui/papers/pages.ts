// What the papers show, worked out without the DOM (tests/papers.test.ts): a kind's notebook page, a device's page
// and its blueprint, what the notebook predicts of a build, the tallies as pencil strokes, and the player's
// pencilled guesses. Everything here reads `known`, the hook's stock, and content; never the deal. A blueprint line
// not yet inked carries no text at all, only the seed its scribble is drawn from.

import { clamp } from '@html-games/core';
import { HOOK } from '../../content/hook.ts';
import { MODIFIER_IDS, type ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLES, PRINCIPLE_IDS, type PrincipleId } from '../../content/principles.ts';
import type { SpeciesId } from '../../content/species.ts';
import { say } from '../../content/text/index.ts';
import { timeOf } from '../../sim/clock.ts';
import { principleFor, rawSteps } from '../../sim/hook/effect.ts';
import { inkedAs, pageOf, sayLine, sayPhrase } from '../../sim/hook/notebook.ts';
import type { Known, Stock } from '../../sim/hook/types.ts';
import type { GameState } from '../../sim/state.ts';

export const two = (n: number) => String(n).padStart(2, '0');

/** "Day 1, 08:40." */
export function when(tick: number): string {
  const t = timeOf(tick);
  return say('hook.when', { day: t.day, hh: two(t.hour), mm: two(t.minute) });
}

/** Work still to do, in game time: "1 h 20 min", "5 min". */
export function timeLeft(ticks: number): string {
  const min = Math.ceil((Math.max(0, ticks) * 60) / 300);
  const h = Math.floor(min / 60);
  return h > 0 ? say('papers.left.hm', { h, m: min % 60 }) : say('papers.left.m', { m: min });
}

/** A tally as pencil strokes: gates of five (four and one across), then what is left. 7 → [5, 2]. */
/** What the scale reads: grams under 10 kg, whole kilograms above. */
export function scale(g: number): string {
  return g < HOOK.scaleKg ? say('hook.g', { n: g }) : say('hook.kg', { n: Math.floor(g / 1000) });
}

export function tallyMarks(n: number): number[] {
  const out: number[] = [];
  for (let left = n; left > 0; left -= 5) out.push(Math.min(5, left));
  return out;
}

/** A principle's or a modifier's name, as Method lists it. */
export function lawWord(id: string): string {
  return (PRINCIPLE_IDS as readonly string[]).includes(id) ? say(`hook.principle.${id}`) : say(`hook.modifier.${id}`);
}

/** A kind of component by its look: "a violet crystal". */
export function lookWord(kind: string): string {
  return say(`hook.look.${kind}`);
}

/** A kind as the scientist knows it: "a violet crystal; hums low; smells of pennies". */
export function describeKind(known: Known, kind: string): string {
  const p = pageOf(known, kind);
  const look = { key: `hook.look.${kind}` };
  if (!p) return lookWord(kind);
  return p.role === 'core'
    ? sayPhrase({ key: 'hook.describe.core', slots: { look, hum: { key: `hook.hum.${p.hum}` }, smell: { key: `hook.smell.${p.smell}` } } })
    : sayPhrase({ key: 'hook.describe.modifier', slots: { look, smell: { key: `hook.smell.${p.smell}` } } });
}

// --- Guesses -----------------------------------------------------------------------------------------------------

/** The player's pencilled guesses, by run (its reference number) and kind: the page's, for its life; never the sim's. */
const guesses: Record<string, Record<string, string>> = {};

export function guessOf(run: string, kind: string): string | null {
  return guesses[run]?.[kind] ?? null;
}

/** A run's guesses, kind → id, for its save (sim/save.ts `Guesses`). */
export function guessesOf(run: string): Record<string, string> {
  return { ...guesses[run] };
}

/** A run's guesses as its save brought them back, in place of any pencilled on the page. */
export function setGuesses(run: string, g: Readonly<Record<string, string>>): void {
  guesses[run] = { ...g };
}

/** Pencil a guess (a principle or modifier id from Method's lists), or rub it out with null. */
export function pencil(run: string, kind: string, id: string | null): void {
  const mine = (guesses[run] ??= {});
  if (id === null) delete mine[kind];
  else mine[kind] = id;
}

// --- A kind's page -----------------------------------------------------------------------------------------------

export interface Marks {
  species: SpeciesId;
  /** The kind of subject in words: "rat". */
  label: string;
  /** Pencil strokes in gates of five. */
  groups: number[];
}

/** One sign's tallies: "Larger: rat ||||, boar |". */
export interface SignRow {
  label: string;
  marks: Marks[];
}

export interface KindView {
  kind: string;
  role: 'core' | 'modifier';
  look: string;
  /** Look, hum, and smell together. */
  describe: string;
  roleWord: string;
  held: number;
  met: string;
  rows: SignRow[];
  /** The pencilled guess: struck through once the page is inked as something else. */
  guess: { id: string; word: string; struck: boolean } | null;
  /** Once established: the name and its per-step effect. */
  ink: { id: string; word: string; effect: string } | null;
}

export function kindView(known: Known, stock: readonly Stock[], kind: string, guess: string | null): KindView | null {
  const p = pageOf(known, kind);
  if (!p) return null;
  const rows: SignRow[] = [];
  const labels: string[] = [];
  // Signs in the order first seen; "no effect seen" last.
  const order = [...p.tallies.filter((t) => t.sign !== null), ...p.tallies.filter((t) => t.sign === null)];
  for (const t of order) {
    const label = t.sign === null ? say(`hook.sign.none.${p.role}`) : say(`hook.sign.${t.sign}`);
    let i = labels.indexOf(label);
    if (i < 0) {
      labels.push(label);
      rows.push({ label, marks: [] });
      i = rows.length - 1;
    }
    rows[i]!.marks.push({ species: t.species, label: say(`hook.kind.${t.species}`), groups: tallyMarks(t.n) });
  }
  const ink = p.ink ? { id: p.ink.as, word: lawWord(p.ink.as), effect: say(`${(PRINCIPLE_IDS as readonly string[]).includes(p.ink.as) ? 'hook.principle' : 'hook.modifier'}.${p.ink.as}.effect`) } : null;
  return {
    kind,
    role: p.role,
    look: lookWord(kind),
    describe: describeKind(known, kind),
    roleWord: say(`hook.role.${p.role}`),
    held: stock.find((x) => x.kind === kind)?.n ?? 0,
    met: when(p.met),
    rows,
    guess: guess === null ? null : { id: guess, word: lawWord(guess), struck: ink !== null && ink.id !== guess },
    ink,
  };
}

// --- What a build will do ----------------------------------------------------------------------------------------

/** What every inked part of a device says it will do (SPEC 10.7, from the notebook alone). */
export interface Will {
  principle: PrincipleId;
  /** Steps at dose 1, 2, and 3, before the subject's size or wits take any off, and before spread. */
  steps: number[];
  lasting: boolean;
  delays: number;
  kin: boolean;
}

/** The build's kinds not yet inked (each once), and, only if there are none, what it will do. */
export function predict(known: Known, core: string, mods: readonly string[]): { unknown: string[]; will: Will | null } {
  const unknown: string[] = [];
  for (const k of [core, ...mods]) if (inkedAs(known, k) === null && !unknown.includes(k)) unknown.push(k);
  if (unknown.length > 0) return { unknown, will: null };
  const as = mods.map((k) => inkedAs(known, k) as ModifierId);
  const count = (m: ModifierId) => as.filter((x) => x === m).length;
  const principle = principleFor(inkedAs(known, core) as PrincipleId, count('invert'));
  const steps = [1, 2, 3].map((dose) => clamp(rawSteps(dose, count('amplify'), count('damp')), 0, HOOK.maxSteps));
  const lasting = count('fix') > count('fade') ? true : count('fix') < count('fade') ? false : PRINCIPLES[principle].lasting;
  return { unknown, will: { principle, steps, lasting, delays: count('delay'), kin: count('kin') > 0 } };
}

/** A prediction in words, one sentence a line. */
export function willLines(w: Will): string[] {
  const out = [say('papers.will.principle', { word: say(`hook.principle.${w.principle}`) }), say(`hook.principle.${w.principle}.effect`)];
  out.push(say('papers.will.steps', { a: w.steps[0]!, b: w.steps[1]!, c: w.steps[2]! }));
  out.push(say(w.lasting ? 'papers.will.lasting' : 'papers.will.passing'));
  if (w.delays > 0) out.push(say('papers.will.delay', { n: w.delays }));
  if (w.kin) out.push(say('papers.will.kin'));
  return out;
}

// --- A device's page ---------------------------------------------------------------------------------------------

/** A blueprint line: legible once its part is inked; until then only the seed of its scribble, and no words. */
export type BlueprintLine = { legible: true; text: string } | { legible: false; seed: string };

export interface DeviceView {
  n: number;
  /** Its parts by look, in the order built (what the scientist knows went in). */
  parts: string[];
  lines: BlueprintLine[];
  /** When every line is legible: what it will do. */
  will: Will | null;
  /** Its trials' lines, with their time. */
  trials: string[];
  flaws: { label: string; groups: number[] }[];
}

/** The seed a blueprint line's scribble is drawn from: the same line, the same scribble. */
export function lineSeed(run: string, device: number, line: number): string {
  return `${run}/device-${device}/line-${line}`;
}

export function deviceView(known: Known, run: string, n: number): DeviceView | null {
  const d = known.devices.find((x) => x.n === n);
  if (!d) return null;
  const lines = d.parts.map((kind, i): BlueprintLine => {
    const as = inkedAs(known, kind);
    if (as === null) return { legible: false, seed: lineSeed(run, n, i) };
    return { legible: true, text: say(i === 0 ? 'papers.book.line.core' : 'papers.book.line.modifier', { look: lookWord(kind), word: lawWord(as) }) };
  });
  const trials = known.lines.filter((l) => l.trial !== null && d.trials.includes(l.trial)).map((l) => `${when(l.tick)} ${sayLine(l)}`);
  return {
    n,
    parts: d.parts.map(lookWord),
    lines,
    will: predict(known, d.parts[0]!, d.parts.slice(1)).will,
    trials,
    flaws: d.flaws.map((f) => ({ label: say(`hook.flaw.${f.flaw}`), groups: tallyMarks(f.n) })),
  };
}

/** The least wits that read the notebook (SPEC 7.7): swapped into a body of fewer, the notebook won't open. */
const READS_AT = 4;

/** Can the notebook be read: has the body the player drives the wits for it? */
export function canRead(s: GameState): boolean {
  return s.bodies[s.scientist.body]!.wits >= READS_AT;
}

/** The notebook's pages, in order: the inside cover, Method, a page a kind met, a page a device. */
export function pageNames(known: Known): string[] {
  return ['cover', 'method', ...known.kinds.map((k) => `kind:${k.kind}`), ...known.devices.map((d) => `device:${d.n}`)];
}

/** Method's theory lists: the principles by group, and the modifiers, each ticked when inked here. */
export function theory(known: Known): { principles: { group: string; items: { id: string; word: string; found: boolean }[] }[]; modifiers: { id: string; word: string; found: boolean }[] } {
  const found = (id: string) => known.kinds.some((k) => k.ink?.as === id);
  const groups = ['body', 'matter', 'mind'] as const;
  return {
    principles: groups.map((g) => ({ group: g, items: PRINCIPLE_IDS.filter((p) => PRINCIPLES[p].group === g).map((id) => ({ id, word: lawWord(id), found: found(id) })) })),
    modifiers: MODIFIER_IDS.map((id) => ({ id, word: lawWord(id), found: found(id) })),
  };
}
