// What the papers show, worked out without the DOM (tests/papers.test.ts): a page of the notebook (a kind, a pairing,
// a feed), a device's page and its blueprint, what the notebook predicts of each end of an arrangement (SPEC 10.7),
// the tallies as pencil strokes, and the player's pencilled guesses. Everything here reads `known`, what is held, and
// content; never the deal. A blueprint line not yet inked carries no text at all, only the seed its scribble is drawn
// from.

import { clamp } from '@html-games/core';
import { ENERGIES, FEED, FORMS, QUALITIES, type QualityId } from '../../content/bench.ts';
import { HOOK } from '../../content/hook.ts';
import { MODIFIER_IDS, type ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLES, PRINCIPLE_IDS, type PrincipleId } from '../../content/principles.ts';
import type { SpeciesId } from '../../content/species.ts';
import { say } from '../../content/text/index.ts';
import { timeOf } from '../../sim/clock.ts';
import { rawSteps } from '../../sim/hook/effect.ts';
import { added } from '../../sim/hook/lines.ts';
import { endParts, inkedAs, keyOf, pageOf, pairingKey, sayLine, sayPhrase } from '../../sim/hook/notebook.ts';
import type { Charge, End, KindPage, Known } from '../../sim/hook/types.ts';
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

/** A length of game time, whole hours said as such: "3 h", "1 h 20 min", "20 min". */
function span(ticks: number): string {
  const min = Math.ceil((ticks * 60) / 300);
  return min % 60 === 0 ? say('papers.left.h', { h: min / 60 }) : timeLeft(ticks);
}

/** What the scale reads: grams under 10 kg, whole kilograms above. */
export function scale(g: number): string {
  return g < HOOK.scaleKg ? say('hook.g', { n: g }) : say('hook.kg', { n: Math.floor(g / 1000) });
}

/** A tally as pencil strokes: gates of five (four and one across), then what is left. 7 → [5, 2]. */
export function tallyMarks(n: number): number[] {
  const out: number[] = [];
  for (let left = n; left > 0; left -= 5) out.push(Math.min(5, left));
  return out;
}

/** Where a principle's, a modifier's, or a feed's quality's name is said. */
const lawKey = (id: string) =>
  (PRINCIPLE_IDS as readonly string[]).includes(id) ? `hook.principle.${id}` : (QUALITIES as readonly string[]).includes(id) ? `hook.quality.${id}` : `hook.modifier.${id}`;

/** A principle's, a modifier's, or a quality's name, as Method lists it. */
export function lawWord(id: string): string {
  return say(lawKey(id));
}

/** A kind of component by its look ("a violet crystal"); a pairing or a feed by its kinds' looks ("pneuma into a violet crystal"). */
export function lookWord(kind: string): string {
  const k = keyOf(kind);
  if (k.is === 'pairing') return say(`bench.pairing.${k.how}`, { a: lookWord(k.a), b: lookWord(k.b) });
  if (k.is === 'feed') return say('bench.feed', { energy: say(`bench.energy.${k.energy}`), look: lookWord(k.kind) });
  return say(`hook.look.${kind}`);
}

/** A kind as the scientist knows it: "a violet crystal; hums low; smells of pennies". A pairing or a feed by its looks. */
function describeKind(known: Known, kind: string): string {
  const p = pageOf(known, kind);
  const look = { key: `hook.look.${kind}` };
  if (!p || p.role === 'pairing' || p.role === 'feed') return lookWord(kind);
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

/** Pencil a guess (a principle, a modifier, or what a feed raises, from Method's lists), or rub it out with null. */
export function pencil(run: string, kind: string, id: string | null): void {
  const mine = (guesses[run] ??= {});
  if (id === null) delete mine[kind];
  else mine[kind] = id;
}

// --- A kind's page -----------------------------------------------------------------------------------------------

interface Marks {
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
  role: KindPage['role'];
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

/** A page of the notebook, with how many pieces of its kind are held (`held`; 0 for a pairing or a feed). */
export function kindView(known: Known, held: number, kind: string, guess: string | null): KindView | null {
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
  const ink = p.ink ? { id: p.ink.as, word: lawWord(p.ink.as), effect: say(`${lawKey(p.ink.as)}.effect`) } : null;
  return {
    kind,
    role: p.role,
    look: lookWord(kind),
    describe: describeKind(known, kind),
    roleWord: say(`hook.role.${p.role}`),
    held,
    met: when(p.met),
    rows,
    guess: guess === null ? null : { id: guess, word: lawWord(guess), struck: ink !== null && ink.id !== guess },
    ink,
  };
}

// --- What a build will do ----------------------------------------------------------------------------------------

/**
 * What every inked page in an end's charge says it will do (SPEC 10.7, from the notebook alone). What a fed inlet
 * raises goes by the volume it is given, and the volume by the dial, so the steps, the hold, and the reach are each
 * given at dose 1, 2, and 3.
 */
interface Will {
  principle: PrincipleId;
  /** The end's form: a barrel's ray or a dish's emitter. */
  form: 'ray' | 'emitter';
  /** Steps at dose 1, 2, and 3, before the subject's size or wits take any off, and before spread. */
  steps: number[];
  lasting: boolean;
  /** A passing effect: how long it holds a step at dose 1, 2, and 3, in ticks; null when lasting. */
  holds: number[] | null;
  /** How far it reaches at dose 1, 2, and 3, in cells: a ray's line, or an emitter's field counted along rows and columns. */
  reach: number[];
  delays: number;
  kin: boolean;
}

/** The inlets fed in an end's charge, by feed page, each with the volume it is given. */
type Fed = readonly { key: string; volumes: readonly number[] }[];

/**
 * What a principle does from an end of this form, through these inked modifier kinds (repeats counted) and with these
 * inlets fed at dose 1, 2, and 3 (each inked feed page's quality, once an inlet, by its volume): SPEC 10.7 in its
 * order. A feed that makes it last is counted as a fix is, at any volume, so fix, a lasting feed, and fade weigh
 * against each other one for one.
 */
function willOf(known: Known, principle: PrincipleId, form: Will['form'], mods: readonly string[], fed: readonly Fed[]): Will {
  const as = mods.map((k) => inkedAs(known, k) as ModifierId);
  const count = (m: ModifierId) => as.filter((x) => x === m).length;
  const doses = [1, 2, 3];
  /** The volumes of the inlets raising this at a dose. */
  const raised = (dose: number, q: QualityId) => fed[dose - 1]!.flatMap((f) => (inkedAs(known, f.key) === q ? f.volumes : []));
  const steps = doses.map((dose) => clamp(rawSteps(dose + FORMS[form].steps + added(FEED.amountSteps, raised(dose, 'amount')), count('amplify'), count('damp')), 0, HOOK.maxSteps));
  const fixes = count('fix') + raised(1, 'lasts').length;
  const def = PRINCIPLES[principle];
  const lasting = fixes > count('fade') ? true : fixes < count('fade') ? false : def.lasting;
  const step = def.lasting ? HOOK.fadeStepTicks : def.stepTicks;
  const hours = (dose: number) => Math.min(raised(dose, 'holds').reduce((a, v) => a + v, 0), FEED.holdMost);
  const holds = lasting ? null : doses.map((dose) => step + FEED.holdTicks * hours(dose));
  const reach = doses.map((dose) => FORMS[form].reach + added(form === 'ray' ? FEED.rayReach : FEED.emitterReach, raised(dose, 'reach')));
  return { principle, form, steps, lasting, holds, reach, delays: count('delay'), kin: count('kin') > 0 };
}

/** Of these page keys, those not yet inked, once each. */
const uninked = (known: Known, keys: readonly string[]) => keys.filter((k, i) => inkedAs(known, k) === null && keys.indexOf(k) === i);

/**
 * What the notebook can predict of each end of an arrangement or a device: `unknown`, the page keys its charge
 * carries not yet inked (its cores, the pairing it is, its modifiers, its feeds: every core in the charge counts);
 * and, only if there are none, what it will do: the core's principle, or the pairing's.
 *
 * `endsAt(dose)`, when told, gives the ends as the sources would feed them at that dial (sim/hook/lines.ts `endsAt`):
 * the prediction is then of those, each fed inlet by the volume it is given at each dose, and an end nothing feeds is
 * left out (an inlet is given something at every dial or at none, so the ends are the same at each). Untold, it is of
 * `ends` as they stand, each inlet at the volume written on it (a device's own `ends` and an arrangement's flow: 1).
 */
export function predictEnds(known: Known, ends: readonly End[], endsAt?: (dose: number) => readonly End[]): { mount: number; thing: End['thing']; unknown: string[]; will: Will | null }[] {
  const byDose = [1, 2, 3].map((dose) => endsAt?.(dose) ?? ends);
  return byDose[0]!.map((e) => {
    const keys: string[] = [];
    const mods: string[] = [];
    const walk = (c: Charge): void => {
      if (c.by) walk(c.by);
      keys.push(c.kind);
      if (c.by) keys.push(pairingKey('drive', c.by.kind, c.kind));
      mods.push(...c.mods);
    };
    for (const c of e.charges) walk(c);
    const first = e.charges[0]!;
    const pairing = e.charges.length > 1 ? pairingKey('join', first.kind, e.charges[1]!.kind) : first.by ? pairingKey('drive', first.by.kind, first.kind) : null;
    if (e.charges.length > 1) keys.push(pairing!);
    const fed = byDose.map((at): Fed => endParts(at.find((x) => x.mount === e.mount) ?? e).feeds);
    keys.push(...mods, ...fed[0]!.map((f) => f.key));
    const unknown = uninked(known, keys);
    const form = e.thing === 'dish' ? 'emitter' : 'ray';
    const will = unknown.length ? null : willOf(known, inkedAs(known, pairing ?? first.kind) as PrincipleId, form, mods, fed);
    return { mount: e.mount, thing: e.thing, unknown, will };
  });
}

/** A prediction in words, one sentence a line: what goes by the dial is said once where it is the same at every dose, else dose by dose. */
export function willLines(w: Will): string[] {
  const out = [say('papers.will.principle', { word: say(`hook.principle.${w.principle}`) }), say(`hook.principle.${w.principle}.effect`)];
  out.push(say('papers.will.steps', { a: w.steps[0]!, b: w.steps[1]!, c: w.steps[2]! }));
  const same = (v: readonly number[]) => v.every((x) => x === v[0]);
  if (w.holds === null) out.push(say('papers.will.lasting'));
  else if (same(w.holds)) out.push(say('papers.will.passing', { time: span(w.holds[0]!) }));
  else out.push(say('papers.will.passingBy', { a: span(w.holds[0]!), b: span(w.holds[1]!), c: span(w.holds[2]!) }));
  if (same(w.reach)) out.push(say(`papers.will.${w.form}`, { n: w.reach[0]! }));
  else out.push(say(`papers.will.${w.form}By`, { a: w.reach[0]!, b: w.reach[1]!, c: w.reach[2]! }));
  if (w.delays > 0) out.push(say('papers.will.delay', { n: w.delays }));
  if (w.kin) out.push(say('papers.will.kin'));
  return out;
}

// --- A device's page ---------------------------------------------------------------------------------------------

/** A blueprint line: legible once its part is inked; until then only the seed of its scribble, and no words. */
type BlueprintLine = { legible: true; text: string } | { legible: false; seed: string };

interface DeviceView {
  n: number;
  /** Its components by look, in the order placed, each kind once (what the scientist knows went in). */
  parts: string[];
  lines: BlueprintLine[];
  /**
   * When every line is legible: what it will do, an entry for each end, with what names the end when it has more
   * than one ("From barrel 2:", "From the dish:"); null until then.
   */
  will: { end: string | null; will: Will }[] | null;
  /** Its trials' lines, with their time. */
  trials: string[];
  flaws: { label: string; groups: number[] }[];
}

/** The seed a blueprint line's scribble is drawn from: the same line, the same scribble. */
export function lineSeed(run: string, device: number, line: number): string {
  return `${run}/device-${device}/line-${line}`;
}

/**
 * A device's page. `ends` are the device's own (`Device.ends`), for what it will do once every line is legible;
 * `endsAt`, when told, the ends as its sources would feed them at each dial (as `predictEnds` takes it).
 */
export function deviceView(known: Known, run: string, n: number, ends: readonly End[] = [], endsAt?: (dose: number) => readonly End[]): DeviceView | null {
  const d = known.devices.find((x) => x.n === n);
  if (!d) return null;
  const roles = d.parts.map((key) => pageOf(known, key)?.role ?? 'core');
  const lines = d.parts.map((key, i): BlueprintLine => {
    const as = inkedAs(known, key);
    if (as === null) return { legible: false, seed: lineSeed(run, n, i) };
    const word = lawWord(as);
    const role = roles[i];
    if (role === 'pairing') return { legible: true, text: say('bench.line.pairing', { pair: lookWord(key), word }) };
    if (role === 'feed') return { legible: true, text: say('bench.line.feed', { feed: lookWord(key), word }) };
    return { legible: true, text: say(role === 'core' ? 'papers.book.line.core' : 'papers.book.line.modifier', { look: lookWord(key), word }) };
  });
  const trials = known.lines.filter((l) => l.trial !== null && d.trials.includes(l.trial)).map((l) => `${when(l.tick)} ${sayLine(l)}`);
  let barrel = 0;
  const said = lines.every((l) => l.legible)
    ? predictEnds(known, ends, endsAt).flatMap((p, _i, all) => {
        const end = p.thing === 'dish' ? say('papers.book.fromDish') : say('papers.book.fromBarrel', { n: ++barrel });
        return p.will ? [{ end: all.length > 1 ? end : null, will: p.will }] : [];
      })
    : [];
  return {
    n,
    parts: d.parts.filter((_, i) => roles[i] === 'core' || roles[i] === 'modifier').map(lookWord),
    lines,
    will: said.length ? said : null,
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

/**
 * The notebook's pages, in order: the inside cover, Method, a page a component met, a page a pairing met, a page a
 * device. A feed has no page of its own: its tallies and ink are on its core kind's page (`feedsOf`).
 */
export function pageNames(known: Known): string[] {
  const of = (roles: readonly KindPage['role'][]) => known.kinds.filter((k) => roles.includes(k.role)).map((k) => `kind:${k.kind}`);
  return ['cover', 'method', ...of(['core', 'modifier']), ...of(['pairing']), ...known.devices.map((d) => `device:${d.n}`)];
}

/** The feed pages of a core kind (an energy into it), in the order met. */
export function feedsOf(known: Known, kind: string): string[] {
  return known.kinds.filter((p) => {
    const k = keyOf(p.kind);
    return k.is === 'feed' && k.kind === kind;
  }).map((p) => p.kind);
}

type Item = { id: string; word: string; found: boolean };

/**
 * Method's theory: the principles by group and the modifiers, each ticked when inked here; and the known terms, the
 * four energies and the four things a fed inlet may raise (never which raises which: that is each kind's, to be found).
 */
export function theory(known: Known): { principles: { group: string; items: Item[] }[]; modifiers: Item[]; energies: string[]; qualities: string[] } {
  const found = (id: string) => known.kinds.some((k) => k.ink?.as === id);
  const groups = ['body', 'matter', 'mind'] as const;
  return {
    principles: groups.map((g) => ({ group: g, items: PRINCIPLE_IDS.filter((p) => PRINCIPLES[p].group === g).map((id) => ({ id, word: lawWord(id), found: found(id) })) })),
    modifiers: MODIFIER_IDS.map((id) => ({ id, word: lawWord(id), found: found(id) })),
    energies: ENERGIES.map((e) => say(`bench.energy.${e}`)),
    qualities: QUALITIES.map(lawWord),
  };
}
