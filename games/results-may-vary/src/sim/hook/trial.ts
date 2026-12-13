// A use of a device, and what is seen of it (SPEC 10.7, 10.8, 11.3, 11.5, 11.6): every use the scientist sees is a
// trial, numbered, with its line. In the chamber (sim/hook/chamber.ts) the eye and the scale read the subject, watched
// from the console. From the hand (sim/hook/hand.ts), and round an emitter that pulses (sim/hook/emitter.ts), the eye
// alone reads, the scientist being one kind of subject; what a use did to the base is written as a note, in cells,
// and is tallied on no page. The scientist always sees their own use from the hand; an emitter's pulse is a trial
// only if they see the cell it lies in (one nobody saw still lands, and is written nowhere).
//
// A use draws on the device's sources (SPEC 10.1, sim/hook/lines.ts `drawOf`): each inlet asks the dose in measures,
// its line's sources give in mount order, and the share an inlet is given is its volume, 1 to 3. An inlet given
// nothing is not fed, and the device acts as it would without it: a quality is lost, a core fed nothing else doesn't
// strike, a driven core strikes as itself. The ends as fed then (`firingEnds`) are what fires; with none, the use is
// refused by whoever asked for it. The draw is taken once, whatever fires, and a misfire takes it too.
//
// Each end carries the charge that reaches it (SPEC 10.1, `actOf`): its principle is its core's, or its pairing's;
// every modifier on the way and every inlet fed on every core in it acts, an inlet by the volume it was given. One
// use fires every end: each barrel along the aimed line as far as its own reach, each a landing of its own, and the
// dish on everything in its field (a pulse fires the dish alone; in the mount every end lands on the subject).
// Spread is rolled once, and each end is a shot of the trial (`Shot`), read on its own. The trial keeps the ends it
// fired with (`Trial.ends`): what is written later of it is read against those, never the device as it is by then.
//
// What counts (SPEC 11.5), a shot at a time, on the one body it is written against: its charge's principle's page
// while that is uninked, in any trial (unless another uninked principle landed on the same body); once that is
// inked, the charge's one modifier or feed not yet inked, and then only if nothing else landed on that body. A page
// takes one sign a trial. A feed's sign is written only when what was seen can mean nothing else (`observe`,
// `endDue`, `checkStayed`).
//
// The flaws (SPEC 10.8): each of the device's flaws rolls on the `trials` stream, in order, at every use. Misfire
// stops it (nothing lands, the draw taken, nothing else shows but burnout); kickback lands the first end's
// principle, at one step, on whoever used it (the body the player drives), at once; scald is 10 harm to the hand
// holding it (none in the mount or lying); echo lands it all again an hour later; bang is a report heard through the
// base; burnout breaks the device after this use. A flaw only adds or stops: none of them is ever a sign.
//
// Watching: what happens later (a delayed landing, an echo, an effect wearing off or staying) is seen, for a
// chamber trial, only while the scientist is at the console and the subject still in (the rack's rats by eye);
// for any other, wherever the scientist sees it (sim/hook/ray.ts `sees`).

import { chance, clamp, dist } from '@html-games/core';
import { FEED, FORMS, type QualityId } from '../../content/bench.ts';
import { HOOK } from '../../content/hook.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { FlawId } from '../../content/flaws.ts';
import type { ModifierId } from '../../content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../../content/principles.ts';
import { eyeSees, PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import type { SpeciesId } from '../../content/species.ts';
import type { Body } from '../body.ts';
import { harmState, hurt } from '../harm.ts';
import { coreOf, feedOf, modOf, pairingOf, type Laws } from '../laws.ts';
import { noise } from '../noise.ts';
import type { GameState } from '../state.ts';
import { resized } from './breakout.ts';
import { endEffect, land, rawSteps, rollSpread, stepsOn, type Seen } from './effect.ts';
import { flowOf } from './flow.ts';
import { added, drawOf, endsAt, type Draw } from './lines.ts';
import { endParts, flawSeen, inkedAs, keyOf, loneUninked, pageOf, tally, who, writeLine } from './notebook.ts';
import { cellsFrom, endCells, handCell, landCells, sees, seesCell, rayCell, struck, trace, type Hit } from './ray.ts';
import { stationAt } from './stations.ts';
import type { Aim, Device, End, Expect, Landing, Phrase, Shot, Trial } from './types.ts';

export function bodyOf(s: GameState, id: number | null): Body | null {
  return id === null ? null : (s.bodies.find((b) => b.id === id) ?? null);
}

/** A scale reading: grams under 10 kg, whole kilograms above. */
function mass(g: number): Phrase {
  return g < HOOK.scaleKg ? { key: 'hook.g', slots: { n: g } } : { key: 'hook.kg', slots: { n: Math.floor(g / 1000) } };
}

/** The fed inlets that raise each thing: the volume each was given. */
type Raised = Record<QualityId, number[]>;

/** The game hours a step inlets of these volumes hold a passing effect, on top of `had` hours: the most in all is `FEED.holdMost`. */
const heldHours = (had: number, volumes: readonly number[]) => Math.min(volumes.reduce((a, v) => a + v, had), FEED.holdMost);
/** The steps one amplify adds. */
const AMPLIFY = rawSteps(0, 1, 0);

/**
 * SPEC 10.7's steps 2, 6, and 7 for a charge out of this end, through these modifiers, with these inlets fed: the
 * steps before the target reads them (the dose, the form's, one and its volume for each inlet raising the amount, two
 * for each amplify, less two for each damp); whether fix, fade, and the inlets that make it last (at any volume) turn
 * it lasting or passing (null: as its principle is); how long after the use it lands; kin; the ticks a step the inlets
 * that hold it add (each its volume in hours, three hours at most); and how far it reaches.
 */
function tuned(mods: readonly ModifierId[], raised: Raised, thing: End['thing'], dose: number) {
  const count = (m: ModifierId) => mods.filter((x) => x === m).length;
  const form = thing === 'barrel' ? FORMS.ray : FORMS.emitter;
  const fixes = count('fix') + raised.lasts.length;
  const fades = count('fade');
  return {
    raw: rawSteps(dose, count('amplify'), count('damp')) + form.steps + added(FEED.amountSteps, raised.amount),
    turned: fixes > fades ? true : fixes < fades ? false : null,
    delays: count('delay'),
    kin: count('kin') > 0,
    hold: heldHours(0, raised.holds) * FEED.holdTicks,
    reach: form.reach + added(thing === 'barrel' ? FEED.rayReach : FEED.emitterReach, raised.reach),
  };
}

/** What an end's charge does at a dose, fed as its charges say (SPEC 10.7, steps 1, 2, 6, and 7), read from the deal. */
interface Act {
  principle: PrincipleId;
  /** Steps before the target reads them and spread. */
  raw: number;
  lasting: boolean;
  /** Ticks after the use that it lands. */
  delay: number;
  kin: boolean;
  /** Ticks a step a passing effect holds beyond its principle's own. */
  hold: number;
  /** Cells: along a barrel's line, or round a dish along rows and columns. */
  reach: number;
}

export function actOf(laws: Laws, end: End, dose: number): Act {
  const parts = endParts(end);
  const key = keyOf(parts.principle);
  const principle = key.is === 'pairing' ? pairingOf(laws, key.how, key.a, key.b)! : coreOf(laws, parts.principle)!.principle;
  const raised: Raised = { amount: [], holds: [], reach: [], lasts: [] };
  for (const f of parts.feeds) {
    const q = feedOf(laws, f.kind, f.energy);
    if (q) raised[q].push(...f.volumes);
  }
  const t = tuned(parts.mods.map((k) => modOf(laws, k)!.modifier), raised, end.thing, dose);
  return { principle, raw: t.raw, lasting: t.turned ?? PRINCIPLES[principle].lasting, delay: t.delays * HOOK.delayTicks, kin: t.kin, hold: t.hold, reach: t.reach };
}

/** What a charge's inked parts predict for this subject, fed as it was at this use, from the notebook alone, its one uninked page left out. */
function expectOf(s: GameState, end: End, lone: string, dose: number, subject: Body): Expect {
  const parts = endParts(end);
  const as = (key: string) => (key === lone ? null : inkedAs(s.known, key));
  const principle = as(parts.principle) as PrincipleId | null;
  const raised: Raised = { amount: [], holds: [], reach: [], lasts: [] };
  for (const f of parts.feeds) {
    const q = as(f.key) as QualityId | null;
    if (q) raised[q].push(...f.volumes);
  }
  const t = tuned(parts.mods.flatMap((k) => (as(k) as ModifierId | null) ?? []), raised, end.thing, dose);
  return {
    principle,
    steps: principle && stepsOn(principle, t.raw, subject, 0, false),
    lasting: principle && (t.turned ?? PRINCIPLES[principle].lasting),
    delays: t.delays,
    kin: t.kin,
    hold: t.hold,
    reach: t.reach,
  };
}

/** How a device is used: mounted, on the chamber's subject; from the hand, at an aim; or an emitter pulsing where it lies, from its cell. */
export type Use = { from: 'chamber'; subject: Body } | { from: 'hand'; aim: Aim } | { from: 'pulse'; cell: { x: number; y: number } };

/** An end that fires in a use: what its charge does, the bodies it lands on, and what it lands on of the base. */
interface Firing {
  end: End;
  act: Act;
  bodies: Body[];
  /** The body its shot is written against, or null. */
  subject: Body | null;
  /** Where a beam stopped on the base, or a dish's field; null on a body, and in the mount. */
  base: Pick<Landing, 'cells' | 'field'> | null;
  hit: Hit | null;
  /** How many cells off a body it lands on is. */
  far: (b: Body) => number;
}

/** A use, done: its trial (null for a pulse nobody saw), whether it fired (not a misfire), what landed on bodies at once, and where the first beam stopped. */
interface Used {
  trial: Trial | null;
  fired: boolean;
  landed: Seen[];
  struck: Hit | null;
}

/** The ends of a use as fed that fire: barrels first, then the dish, each in mount order; a pulse fires the dish alone. */
const fires = (fed: readonly End[], from: Use['from']): End[] => [...(from === 'pulse' ? [] : fed.filter((e) => e.thing === 'barrel')), ...fed.filter((e) => e.thing === 'dish')];

/**
 * The ends that would fire if this device were used now at this dose, as its sources would feed it (the draw's
 * volumes on their charges). None: no core that strikes at this dose reaches an end that fires, and the use is refused.
 */
export function firingEnds(s: GameState, d: Device, dose: number, from: Use['from']): End[] {
  return fires(endsAt(d.build, s.hook.pieces, s.hook.sources, dose), from);
}

/** The draw is taken from the device's sources: a vial drawn empty holds no energy; the grip's cell is on its build. */
function takeDraw(s: GameState, d: Device, draw: Draw): void {
  for (const line of draw.lines) {
    for (const t of line.takes) {
      if (t.source === null) {
        const grip = d.build.fitted.find((f) => f.mount === t.mount)!;
        grip.level = (grip.level ?? 0) - t.n;
        continue;
      }
      const src = s.hook.sources[t.source - 1]!;
      src.level -= t.n;
      if (src.level === 0 && src.thing === 'vial') src.energy = null;
    }
  }
}

/** Where each end that fires in a use lands. */
function firings(s: GameState, ends: readonly End[], dose: number, use: Use, user: Body, centre: { x: number; y: number }): Firing[] {
  return ends.flatMap((end): Firing[] => {
    const act = actOf(s.laws, end, dose);
    // In the mount, every end lands on the subject: an emitter fills the chamber.
    if (use.from === 'chamber') return [{ end, act, bodies: [use.subject], subject: use.subject, base: null, hit: null, far: () => 0 }];
    if (end.thing === 'dish') {
      const far = (b: Body) => cellsFrom(b, centre.x, centre.y);
      const bodies = s.bodies.filter((b) => far(b) <= act.reach);
      const subject = bodies.includes(user) ? user : (bodies.reduce<Body | null>((a, b) => (a === null || far(b) < far(a) ? b : a), null));
      return [{ end, act, bodies, subject, base: { field: { ...centre, reach: act.reach } }, hit: null, far }];
    }
    if (use.from === 'pulse') return [];
    if ('self' in use.aim) return [{ end, act, bodies: [user], subject: user, base: null, hit: null, far: () => 0 }];
    const hit = trace(s, use.aim.ray, Math.min(use.aim.len, act.reach), user.id);
    const body = bodyOf(s, hit.body);
    return [{ end, act, bodies: body ? [body] : [], subject: body, base: body ? null : { cells: { ray: use.aim.ray, hit: hit.i, door: hit.door } }, hit, far: () => hit.i }];
  });
}

/**
 * The page a shot counts for (SPEC 11.5; see the header), from the notebook alone: its charge's principle's while
 * that is uninked, unless another uninked principle landed on its subject; then the charge's one uninked modifier or
 * feed, if nothing else landed on its subject.
 */
function loneOf(s: GameState, all: Firing[], f: Firing): string | null {
  if (!f.subject) return null;
  const parts = endParts(f.end);
  const also = all.filter((x) => x !== f && x.bodies.includes(f.subject!)).map((x) => endParts(x.end).principle);
  if (inkedAs(s.known, parts.principle) === null) return also.some((k) => k !== parts.principle && inkedAs(s.known, k) === null) ? null : parts.principle;
  return also.length > 0 ? null : loneUninked(s.known, [...parts.mods, ...parts.feeds.map((x) => x.key)]);
}

/** Phrases as one phrase, said in order. */
const joined = (phrases: Phrase[]): Phrase => phrases.reduce((a, b) => ({ key: 'hook.line.also', slots: { a, b } }));

/**
 * Device `d` is used at `dose` (SPEC 10.7, every step in order): the flaws rolled, the draw taken from its sources,
 * each end's landings made or set for later, the trial and its line written. Only for a use some end fires in
 * (`firingEnds`: whoever asks refuses one that none does). `user` is who used it (the body the player drives), for
 * kickback and scald; `at` is where the device is (mm), for its sound.
 */
export function useDevice(s: GameState, d: Device, dose: 1 | 2 | 3, use: Use, user: Body, at: { x: number; y: number }): Used {
  const spread = rollSpread(s.rng.trials);
  const shows: FlawId[] = [];
  for (const f of s.laws.flaws) if (f.device === d.n && chance(s.rng.trials, 1, f.odds)) shows.push(f.flaw);
  // What its sources give at this dose, and the ends as that feeds them; then the measures are gone, fire or misfire.
  const draw = drawOf(d.build, s.hook.pieces, s.hook.sources, dose);
  const ends = fires(flowOf(d.build, s.hook.pieces, s.hook.sources, draw.given).ends, use.from);
  takeDraw(s, d, draw);

  const centre = use.from === 'hand' ? handCell(s) : use.from === 'pulse' ? use.cell : { x: Math.floor(at.x / 1000), y: Math.floor(at.y / 1000) };
  const all = firings(s, ends, dose, use, user, centre);
  const first = all[0]!;
  const inHand = d.where === 'hand';

  let trial: Trial | null = null;
  if (use.from !== 'pulse' || seesCell(s, centre.x, centre.y)) {
    const shots: Shot[] = [];
    for (const f of all) {
      const mine = loneOf(s, all, f);
      const lone = mine !== null && !shots.some((x) => x.lone === mine) ? mine : null;
      const expect = lone && f.subject ? expectOf(s, f.end, lone, dose, f.subject) : null;
      shots.push({
        end: f.end.mount,
        subject: f.subject?.id ?? null,
        species: f.subject?.species ?? null,
        lone,
        expect,
        beyond: expect ? f.bodies.filter((b) => f.far(b) > expect.reach).map((b) => b.id) : [],
        signed: false,
      });
    }
    trial = { n: s.hook.trials.length + 1, device: d.n, from: use.from, subject: shots[0]!.subject, species: shots[0]!.species, dose, firedAt: s.tick, ends, shots, signed: false };
    s.hook.trials.push(trial);
    s.known.devices.find((x) => x.n === d.n)?.trials.push(trial.n);
  }
  const n = trial?.n ?? null;
  /** A flaw that showed is tallied on the device's page if the use was seen. */
  const flaw = (f: FlawId) => {
    if (trial) flawSeen(s, d.n, f);
  };

  const slots = { n: n ?? 0, device: d.n, dose };
  const phrases: Phrase[] = [];
  if (first.subject) phrases.push({ key: use.from === 'chamber' ? 'hook.line.head' : use.from === 'hand' ? 'hook.line.hand' : 'hook.line.pulse', slots: { ...slots, who: who(first.subject) } });
  else if (first.hit) phrases.push({ key: 'hook.line.handAt', slots: { ...slots, at: struck(s, first.hit) } });
  else phrases.push({ key: 'hook.line.pulseNone', slots });

  const landed: Seen[] = [];
  const fired = !shows.includes('misfire');
  if (!fired) {
    phrases.push({ key: 'hook.flaw.misfire.line' });
    flaw('misfire');
  } else {
    noise(s, { kind: 'fire', x: at.x, y: at.y, device: d.n, dose });
    if (all.some((f) => f.end.thing === 'dish')) s.hook.pulses.push({ device: d.n, x: centre.x, y: centre.y, tick: s.tick });
    all.forEach((f, i) => {
      const a = f.act;
      const when = s.tick + a.delay;
      const l = { at: when, trial: n, end: f.end.mount, principle: a.principle, lasting: a.lasting, echo: false, ...(a.hold > 0 ? { hold: a.hold } : {}) };
      const kin = a.kin ? s.bodies.filter((b) => !f.bodies.includes(b) && b.id !== s.scientist.body && f.bodies.some((t) => t.species === b.species && dist(b.x, b.y, t.x, t.y) <= HOOK.kinReach)) : [];
      const landings: Landing[] = [
        ...f.bodies.map((b): Landing => ({ ...l, body: b.id, steps: stepsOn(a.principle, a.raw, b, spread, false) })),
        ...kin.map((b): Landing => ({ ...l, body: b.id, steps: stepsOn(a.principle, a.raw, b, spread, true), kin: true })),
      ];
      // Cells read nothing (SPEC 10.7, step 3).
      if (f.base) landings.push({ ...l, body: null, steps: clamp(a.raw + spread, 0, HOOK.maxSteps), ...f.base });
      if (shows.includes('echo')) s.hook.pending.push(...landings.map((x) => ({ ...x, at: x.at + HOOK.echoTicks, echo: true })));

      // What this end's shot showed at once: on its subject, then on the base.
      const seen: Phrase[] = [];
      if (when > s.tick) s.hook.pending.push(...landings);
      const now = when > s.tick ? [] : landings.flatMap((x) => (x.body === null ? [] : (land(s, x) ?? [])));
      landed.push(...now);
      if (trial && f.subject) seen.push(...observe(s, trial, trial.shots[i]!, now.filter((x) => watched(s, trial, x.body)), false));
      if (f.base) {
        const note = when > s.tick ? [{ key: 'hook.cells.none' }] : landCells(s, landings.at(-1)!);
        if (!f.subject || note[0]!.key !== 'hook.cells.none') seen.push(...note);
      }
      // The first shot is the line's own; another on the same body follows it; any other is set apart under its own head.
      if (i === 0 || (f.subject !== null && f.subject === first.subject)) phrases.push(...seen);
      else {
        const head: Phrase =
          f.end.thing === 'dish'
            ? f.subject
              ? { key: 'hook.line.dish', slots: { who: who(f.subject) } }
              : { key: 'hook.line.dishNone' }
            : f.subject
              ? { key: 'hook.line.beamOn', slots: { who: who(f.subject) } }
              : { key: 'hook.line.beamAt', slots: { at: struck(s, f.hit!) } };
        phrases.push(joined([head, ...seen]));
      }
    });
    if (shows.includes('kickback')) {
      // The one who used it takes the first end's principle too, at one step, at once: a flaw, never a sign.
      const kick = land(s, { at: s.tick, trial: n, body: user.id, principle: first.act.principle, steps: 1, lasting: first.act.lasting, echo: false, kick: true });
      phrases.push(kick?.eye ? { key: 'hook.flaw.kickback.line', slots: { who: who(user), word: { key: `hook.word.${kick.sign}` } } } : { key: 'hook.flaw.kickback.none', slots: { who: who(user) } });
      flaw('kickback');
    }
    if (shows.includes('scald')) {
      if (inHand) hurt(s, user, HOOK.scaldHarm, 'scald');
      phrases.push({ key: inHand ? 'hook.flaw.scald.line' : use.from === 'chamber' ? 'hook.flaw.scald.mount' : 'hook.flaw.scald.lying' });
      flaw('scald');
    }
    if (shows.includes('bang')) {
      noise(s, { kind: 'bang', x: at.x, y: at.y, device: d.n });
      phrases.push({ key: 'hook.flaw.bang.line' });
      flaw('bang');
    }
  }
  if (shows.includes('burnout')) {
    phrases.push({ key: 'hook.flaw.burnout.line', slots: { device: d.n, look: { key: `hook.look.${burnOut(s, d)}` } } });
    flaw('burnout');
  }
  if (trial) writeLine(s, trial.n, phrases);
  return { trial, fired, landed, struck: first.hit };
}

/**
 * Burnout: the device breaks; its first modifier piece placed, else its first core piece, is ruined; the rest go back
 * to the stores, and its sources, each holding what it held.
 */
function burnOut(s: GameState, d: Device): string {
  const placed = d.build.placed.map((p) => s.hook.pieces.find((x) => x.id === p.piece)!);
  const ruined = placed.find((p) => !isCoreLook(p.kind)) ?? placed.find((p) => isCoreLook(p.kind))!;
  ruined.ruined = true;
  for (const p of placed) if (p !== ruined) p.device = null;
  for (const x of s.hook.sources) if (x.device === d.n) x.device = null;
  if (d.where === 'mount') s.hook.chamber.device = null;
  if (d.where === 'hand') s.scientist.hand = null;
  d.where = 'broken';
  delete d.peg;
  d.on = false;
  return ruined.kind;
}

/** A sign seen by eye, as a phrase of the line: with the body's state for wounds, the other mind for a swap. */
function eyePhrase(s: GameState, x: Seen): Phrase {
  const b = bodyOf(s, x.body)!;
  if (x.sign === 'healed' || x.sign === 'wounded') return { key: `hook.eye.${x.sign}`, slots: { state: { key: `hook.harm.${harmState(b)}` } } };
  if (x.sign === 'mindsExchanged') return { key: 'hook.eye.mindsExchanged', slots: { other: who(bodyOf(s, x.other)!) } };
  return { key: `hook.eye.${x.sign}` };
}

/** A shot's page takes a sign from this trial. */
function signs(s: GameState, trial: Trial, shot: Shot, sign: SignId, species: SpeciesId): void {
  tally(s, shot.lone!, sign, species);
  shot.signed = true;
  trial.signed = true;
}

/** The end a shot is of, as the notebook's pages: as it was fed at that use, whatever the device is by now. */
function partsOf(trial: Trial, shot: Shot) {
  return endParts(trial.ends.find((e) => e.mount === shot.end)!);
}

/** Ticks a step an effect of this principle holds when it passes: its own, or fade's for a lasting one. */
const stepTime = (p: PrincipleId) => (PRINCIPLES[p].lasting ? HOOK.fadeStepTicks : PRINCIPLES[p].stepTicks);

/**
 * What one shot's landings showed, as phrases of the line, and its sign tallied on the one page it counts for.
 * `later` is a landing after the trial (a delay): "no effect seen" is tallied only at the trial itself. `counts`
 * false: written, never tallied (an echo). Outside the chamber only the eye reads.
 */
function observe(s: GameState, trial: Trial, shot: Shot, landed: Seen[], later: boolean, counts = true): Phrase[] {
  const seen = trial.from === 'chamber' ? landed : landed.map((x) => ({ ...x, scale: null, visible: x.eye }));
  // The subject is on the scale in the chamber; others in a dish's field, and others of its kind, only the eye sees.
  const mine = seen.find((x) => x.body === shot.subject && !x.kin && x.visible) ?? null;
  const others = seen.filter((x) => x.body !== shot.subject && !x.kin && x.eye);
  const kin = seen.filter((x) => x.kin && x.eye);
  const parts = partsOf(trial, shot);
  const phrases: Phrase[] = [];
  if (mine) {
    if (mine.scale) {
      phrases.push({ key: `hook.obs.mass.${mine.sign}`, slots: { a: mass(mine.scale.a), b: mass(mine.scale.b) } });
      if (inkedAs(s.known, parts.principle) !== null) phrases.push(mine.steps === 1 ? { key: 'hook.obs.step' } : { key: 'hook.obs.steps', slots: { n: mine.steps } });
    } else phrases.push(eyePhrase(s, mine));
  } else if (!later) phrases.push({ key: 'hook.obs.none' });
  if (others.length > 0) phrases.push({ key: 'hook.field.others', slots: { count: others.length, sign: { key: `hook.word.${others[0]!.sign}` } } });
  if (kin.length > 0) phrases.push({ key: 'hook.obs.kin', slots: { count: kin.length, sign: { key: `hook.word.${kin[0]!.sign}` } } });

  const ex = shot.expect;
  if (!counts || !shot.lone || !ex || shot.signed || shot.species === null) return phrases;
  const role = pageOf(s.known, shot.lone)?.role;
  if (ex.principle === null) {
    // The principle is the unknown: its sign is what was seen, unless an inked charge that landed on the same subject shows the same.
    const inked = trial.shots.filter((x) => x !== shot && x.subject === shot.subject).map((x) => inkedAs(s.known, partsOf(trial, x).principle) as PrincipleId | null);
    if (mine && !inked.some((p) => p !== null && PRINCIPLE_SIGNS[p].sign === mine.sign)) signs(s, trial, shot, mine.sign, shot.species);
  } else if (ex.steps !== null) {
    // A modifier or a feed is: its sign is what the inked parts don't predict.
    const told = mine !== null && mine.principle === ex.principle;
    const far = seen.find((x) => !x.kin && x.eye && shot.beyond.includes(x.body));
    if (told && mine.scale && mine.steps - ex.steps >= 2) signs(s, trial, shot, 'stronger', shot.species);
    else if (role === 'feed' && far) {
      phrases.push({ key: 'hook.obs.beyond' });
      signs(s, trial, shot, 'beyondReach', bodyOf(s, far.body)!.species);
    } else if (role !== 'modifier') {
      // A feed shows nothing else at a landing.
    } else if (told && mine.scale && ex.steps - mine.steps >= 2) signs(s, trial, shot, 'weaker', shot.species);
    else if (mine && s.tick - trial.firedAt > ex.delays * HOOK.delayTicks) signs(s, trial, shot, 'late', shot.species);
    else if (kin.length > 0 && !ex.kin) signs(s, trial, shot, 'kinToo', shot.species);
    // A passing effect seen to land: if it is still in force past the longest anything else the one uninked page
    // could be allows, it was made to last (fix's sign, or the sign of a feed that makes it last).
    const e = told && ex.lasting === false ? s.hook.effects.find((x) => x.trial === trial.n && x.end === shot.end && x.body === shot.subject && x.landedAt === s.tick && !x.kick) : undefined;
    if (e && mine) {
      const per = stepTime(ex.principle) + ex.hold;
      // The scale gives the steps that landed. The eye alone doesn't: the most they could be is two more for each
      // copy of the uninked modifier, or one and its volume more for each inlet of the uninked feed, and a step of
      // spread.
      const volumes = role === 'feed' ? parts.feeds.find((f) => f.key === shot.lone)!.volumes : [];
      const more = role === 'feed' ? added(FEED.amountSteps, volumes) : AMPLIFY * parts.mods.filter((k) => k === shot.lone).length;
      const most = mine.scale ? mine.steps : Math.min(HOOK.maxSteps, ex.steps + more + 1);
      // A feed might instead hold it longer: each inlet its volume in hours a step, three hours at most with those inked.
      const held = role === 'feed' ? stepTime(ex.principle) + heldHours(ex.hold / FEED.holdTicks, volumes) * FEED.holdTicks : per;
      const plain = mine.scale ? mine.steps : Math.min(HOOK.maxSteps, ex.steps + 1);
      e.check = s.tick + Math.max(most * per, plain * held);
    }
  }
  if (!shot.signed && !later) tally(s, shot.lone, null, shot.species);
  return phrases;
}

/**
 * Is a landing or an ending on this body, from this trial, watched? In the chamber the scientist must be at the
 * console: the trial's subject is watched while it is still in the chamber; others of its kind where they are kept
 * (the rack beside the console), by eye. Anywhere else: if the scientist sees it.
 */
function watched(s: GameState, trial: Trial, body: number): boolean {
  const b = bodyOf(s, body);
  if (!b) return false;
  if (trial.from !== 'chamber') return sees(s, b);
  if (!stationAt(s, 'console')) return false;
  if (body === trial.subject) return b.place === 'chamber' && s.hook.chamber.subject === body;
  return b.place === 'rack' || b.place === 'pen';
}

/** Landings come due: delayed ones and echoes, an end's together. */
function landDue(s: GameState): void {
  while (true) {
    const first = s.hook.pending.find((l) => l.at <= s.tick);
    if (!first) return;
    const group = s.hook.pending.filter((l) => l.at <= s.tick && l.trial === first.trial && l.end === first.end && l.echo === first.echo);
    s.hook.pending = s.hook.pending.filter((l) => !group.includes(l));
    const landed = group.flatMap((l) => (l.body === null ? [] : (land(s, l) ?? [])));
    const base = group.find((l) => l.body === null);
    const note = base ? landCells(s, base) : [];
    // A pulse nobody saw lands unwritten.
    const trial = first.trial === null ? null : s.hook.trials[first.trial - 1]!;
    const shot = trial?.shots.find((x) => x.end === first.end);
    if (!trial || !shot) continue;
    const subject = bodyOf(s, shot.subject);
    const seen = landed.filter((x) => watched(s, trial, x.body));
    // On a body: written if a change was seen. An echo writes what it did, never a sign: it is a flaw (SPEC 11.3).
    const phrases: Phrase[] = [];
    if (subject && seen.some((x) => (trial.from === 'chamber' ? x.visible : x.eye))) phrases.push({ key: 'hook.line.later', slots: { n: trial.n, who: who(subject) } }, ...observe(s, trial, shot, seen, true, !first.echo));
    // On the base: written if the scientist sees the cell struck, or the dish.
    const c = base?.cells ? rayCell(base.cells.ray, base.cells.hit) : base?.field;
    // (A dish's field that changed nothing is not written: it pulses by the hour.)
    if (c && seesCell(s, c.x, c.y) && (note[0]!.key !== 'hook.cells.none' || (phrases.length === 0 && !base?.field))) {
      if (phrases.length === 0) phrases.push({ key: 'hook.line.laterAt', slots: { n: trial.n } });
      phrases.push(...note);
    }
    if (phrases.length > 0) {
      // An echo's flaw line, tallied only when seen.
      if (first.echo) {
        flawSeen(s, trial.device, 'echo');
        phrases.splice(1, 0, { key: 'hook.flaw.echo.line' });
      }
      writeLine(s, trial.n, phrases);
    }
    if (subject && group.some((l) => l.body === subject.id) && subject.place === 'chamber' && s.hook.chamber.subject === subject.id) {
      resized(s, subject, landed.find((x) => x.body === subject.id)?.massBefore ?? subject.mass, trial.n);
    }
  }
}

/** Passing effects come to their end and are undone. One seen on its subject is written as worn off. */
function endDue(s: GameState): void {
  for (const e of s.hook.effects.filter((x) => x.until !== null && x.until <= s.tick)) {
    const b = bodyOf(s, e.body);
    const before = b?.mass ?? 0;
    const scale = endEffect(s, e);
    if (!b) continue;
    const c = s.hook.chamber;
    const trial = e.trial === null ? undefined : s.hook.trials[e.trial - 1];
    const shot = trial?.shots.find((x) => x.end === e.end);
    const isSubject = c.subject === b.id && b.place === 'chamber';
    // On the scale in the chamber, watched from the console; anywhere else only what the eye could see of it.
    const seen = e.visible && !e.kick && ((isSubject && stationAt(s, 'console')) || (trial !== undefined && trial.from !== 'chamber' && shot?.subject === b.id && eyeSees(e.principle, e.steps) && sees(s, b)));
    if (seen && trial) {
      const phrases: Phrase[] = [{ key: 'hook.line.later', slots: { n: trial.n, who: who(b) } }];
      if (scale && isSubject) phrases.push({ key: 'hook.obs.mass', slots: { a: mass(scale.a), b: mass(scale.b) } });
      const ex = shot?.expect;
      const counts = shot && shot.lone && ex && ex.principle === e.principle && !shot.signed && shot.subject === b.id && shot.species;
      const role = counts ? pageOf(s.known, shot.lone!)?.role : undefined;
      // By the inked parts a passing effect, worn off at a time that no whole number of steps gives (the scale's
      // own steps where it read them): something held it longer. Stronger alone would end on a whole step.
      const per = stepTime(e.principle) + (ex?.hold ?? 0);
      const held = s.tick - e.landedAt;
      const read = trial.from === 'chamber' && PRINCIPLE_SIGNS[e.principle].scale;
      const late = read ? held !== e.steps * per : held % per !== 0 || held > HOOK.maxSteps * per;
      if (counts && role === 'feed' && ex!.lasting === false && late) {
        phrases.push({ key: 'hook.obs.woreOffLate' });
        signs(s, trial, shot, 'woreOffLate', shot.species!);
      } else {
        phrases.push({ key: 'hook.obs.woreOff' });
        // A lasting effect, by the inked parts, seen to wear off: fade's sign.
        if (counts && role === 'modifier' && ex!.lasting === true) signs(s, trial, shot, 'woreOff', shot.species!);
      }
      writeLine(s, trial.n, phrases);
    }
    if (isSubject && b.mass !== before) resized(s, b, before, e.trial);
  }
  for (const e of endCells(s)) {
    const where = e.door ? s.fixtures.find((f) => f.id === e.door!.id) : e.cells[0];
    if (e.trial !== null && where && seesCell(s, where.x, where.y)) writeLine(s, e.trial, [{ key: 'hook.line.laterAt', slots: { n: e.trial } }, { key: 'hook.cells.back' }]);
  }
}

/** A passing effect still in force past all the inked parts and its one uninked page could otherwise allow, seen: it was made to last. */
function checkStayed(s: GameState): void {
  for (const e of s.hook.effects) {
    if (e.check === null || e.check > s.tick) continue;
    e.check = null;
    const trial = e.trial === null ? undefined : s.hook.trials[e.trial - 1];
    const shot = trial?.shots.find((x) => x.end === e.end);
    if (!trial || !shot || !e.visible || e.kick || !watched(s, trial, e.body) || !shot.lone || shot.signed || !shot.species) continue;
    if (trial.from !== 'chamber' && !eyeSees(e.principle, e.steps)) continue;
    const b = bodyOf(s, e.body)!;
    writeLine(s, trial.n, [{ key: 'hook.line.later', slots: { n: trial.n, who: who(b) } }, { key: 'hook.obs.stayed' }]);
    signs(s, trial, shot, pageOf(s.known, shot.lone)?.role === 'feed' ? 'didNotWearOff' : 'stayed', shot.species);
  }
}

/** A tick of what devices have done: landings due, effects ending (on bodies and the base), effects that stayed. */
export function tickTrials(s: GameState): void {
  landDue(s);
  endDue(s);
  checkStayed(s);
}
