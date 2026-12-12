// How a device works on a body (SPEC 10.7), on whole numbers, rounding down: the steps (the dose, two more for each
// amplify, two less for each damp; the form's and the feeds' are added by sim/hook/trial.ts `actOf`, which reads the
// deal), what the target reads (a body principle loses a step over 100 kg and two over 1,000 kg; a mind principle
// one on wits 2 or under), spread (SPEC 10.9: a step either way, 1 in 6 each), the 0-to-6 clamp; then the effect a
// step (SPEC 10.4) on the body's fields. Passing effects are kept in `hook.effects` to be undone exactly, each
// holding its principle's time a step and whatever its fed inlets add; lasting ones stack. Nothing here reads the
// deal: the screens import `rawSteps`.
//
// Harm (SPEC 10.4): mend and wither take off or add 15 a step, spark adds 5 a step (and the scientist drops what is
// in hand), heat and freeze do 10 at once for each 10 °C a landing takes a body past its range; always through
// sim/harm.ts. Swap (SPEC 7.7, 10.4): the body's mind and the nearest other body's within 3 cells (through walls; not
// a dead one, not one in hand) change places: `mind`, wits, temper, and nerve, and `scientist.body` follows the
// scientist's mind. Nothing else of either changes; it changes back when it passes. Spark leaves nothing to undo.

import { clamp, dist, nextInt, type RngState } from '@html-games/core';
import { HOOK } from '../../content/hook.ts';
import { PRINCIPLES, type PrincipleId } from '../../content/principles.ts';
import { eyeSees, PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import type { Body } from '../body.ts';
import { harmState, heal, hurt } from '../harm.ts';
import type { GameState } from '../state.ts';
import { letGo } from './held.ts';
import type { Effect, Landing, Undo } from './types.ts';

/** Step 2, less the form's steps and the feeds': the dose, plus two for each amplify, less two for each damp. */
export function rawSteps(dose: number, amps: number, damps: number): number {
  return dose + 2 * amps - 2 * damps;
}

/** Step 3: the steps a target takes off by its size (body principles) or its wits (mind principles). */
export function targetLoses(p: PrincipleId, body: { mass: number; wits: number }): number {
  const group = PRINCIPLES[p].group;
  if (group === 'body') return body.mass > HOOK.hugeBody ? 2 : body.mass > HOOK.bigBody ? 1 : 0;
  if (group === 'mind') return body.wits <= HOOK.simpleMind ? 1 : 0;
  return 0;
}

/** Step 4: spread, rolled once a use on the `trials` stream: -1 on 1 in 6, +1 on 1 in 6, else 0. */
export function rollSpread(r: RngState): number {
  const roll = nextInt(r, HOOK.spreadIn);
  return roll === 0 ? -1 : roll === 1 ? 1 : 0;
}

/** Steps 3 to 5 on one body: the raw steps, less what it reads, with spread, less one if reached by kin; 0 to 6. */
export function stepsOn(p: PrincipleId, raw: number, body: { mass: number; wits: number }, spread: number, byKin: boolean): number {
  return clamp(raw - targetLoses(p, body) + spread - (byKin ? 1 : 0), 0, HOOK.maxSteps);
}

/** Growth on a mass: × (2 + steps) ÷ 2. */
export function grown(mass: number, steps: number): number {
  return Math.floor((mass * (2 + steps)) / 2);
}

/** Shrink on a mass: × 2 ÷ (2 + steps), never under a gram. */
export function shrunk(mass: number, steps: number): number {
  return Math.max(1, Math.floor((mass * 2) / (2 + steps)));
}

/** What a landing did, as it could be seen: the principle's sign, whether the eye or the scale caught it, the scale's readings. */
export interface Seen {
  body: number;
  /** Reached by kin, not struck. */
  kin: boolean;
  principle: PrincipleId;
  sign: SignId;
  steps: number;
  /** The eye saw it (SPEC 11.3's thresholds). */
  eye: boolean;
  /** The eye or the scale caught it. */
  visible: boolean;
  /** The scale's readings before and after, when the scale reads this sign. */
  scale: { a: number; b: number } | null;
  /** The body's own mass changed (so its box may have). */
  massChanged: boolean;
  massBefore: number;
  /** Swap: the body it exchanged minds with; else null. */
  other: number | null;
}

function noUndo(): Undo {
  return { mass: 0, massAfter: 0, massNum: 1, massDen: 1, speed: 0, temper: 0, heat: 0, num: 1, den: 1, heldFast: false, asleep: false, unseen: false, harm: 0, swapWith: null };
}

/** Set a body's own temper (what its effects in force hold as `base`, or its field if none is), and settle it. */
function ownTemper(s: GameState, b: Body, temper: number): void {
  let any = false;
  for (const e of s.hook.effects) {
    if (e.body !== b.id) continue;
    e.base.temper = temper;
    any = true;
  }
  if (any) settle(s, b);
  else b.temper = temper;
}

/** Two bodies exchange minds: `mind`, wits, nerve, and their own temper; the player drives whichever holds the scientist's. */
function exchangeMinds(s: GameState, a: Body, o: Body): void {
  const ta = baseOf(s, a).temper;
  const to = baseOf(s, o).temper;
  [a.mind, o.mind] = [o.mind, a.mind];
  [a.wits, o.wits] = [o.wits, a.wits];
  [a.nerve, o.nerve] = [o.nerve, a.nerve];
  ownTemper(s, a, to);
  ownTemper(s, o, ta);
  if (a.mind === 0) s.scientist.body = a.id;
  else if (o.mind === 0) s.scientist.body = o.id;
}

/** The nearest other body within swap's reach (the lowest id on a tie), with a mind: not dead, not in hand. */
function nearestMind(s: GameState, b: Body): Body | null {
  let best: Body | null = null;
  let bestD = HOOK.swapReach + 1;
  for (const o of s.bodies) {
    if (o.id === b.id || o.place === 'carried' || harmState(o) === 'dead') continue;
    const d = dist(o.x, o.y, b.x, b.y);
    if (d < bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

/** How far past its range a heat is, in tenths of a °C. */
function past(b: Body, heat: number): number {
  return Math.max(0, heat - b.heatMax, b.heatMin - heat);
}

/** The body's own speed and temper: what every effect in force on it holds, or its fields if none is. */
function baseOf(s: GameState, b: Body): { speed: number; temper: number } {
  const e = s.hook.effects.find((x) => x.body === b.id);
  return e ? e.base : { speed: b.speed, temper: b.temper };
}

/**
 * Set the body's scale reading, its speed and temper, and its held, asleep, and unseen flags from its mass, its
 * own stats, and the effects in force. Speed and temper are worked out afresh each time (the body's own, plus
 * what each effect adds, held to 0 to 10), so effects that overlap and end in any order leave no drift.
 */
export function settle(s: GameState, b: Body): void {
  let num = 1;
  let den = 1;
  let speed = 0;
  let temper = 0;
  let base: Effect['base'] | null = null;
  let heldFast = false;
  let asleep = false;
  let unseen = false;
  for (const e of s.hook.effects) {
    if (e.body !== b.id) continue;
    base = e.base;
    speed += e.undo.speed;
    temper += e.undo.temper;
    num *= e.undo.num;
    den *= e.undo.den;
    heldFast = heldFast || e.undo.heldFast;
    asleep = asleep || e.undo.asleep;
    unseen = unseen || e.undo.unseen;
  }
  b.scaleMass = Math.floor((b.mass * num) / den);
  if (base) {
    b.speed = clamp(base.speed + speed, 0, HOOK.statMax);
    b.temper = clamp(base.temper + temper, 0, HOOK.statMax);
  }
  b.heldFast = heldFast;
  b.asleep = asleep;
  b.unseen = unseen;
}

/**
 * Step 9: a landing takes effect on its body at its steps. Returns what could be seen, or null if nothing landed
 * (0 steps, a principle not built, or no such body). Lasting effects stack; a passing or fixed one is kept in
 * `hook.effects`, ending `stepTicks` a step after now (fade's 2 hours a step for a faded lasting principle), and
 * later by the landing's `hold` a step.
 */
export function land(s: GameState, l: Landing): Seen | null {
  const b = s.bodies.find((x) => x.id === l.body);
  const def = PRINCIPLES[l.principle];
  if (!b || l.steps <= 0 || !def.built) return null;
  const k = l.steps;
  const scaleBefore = b.scaleMass;
  const massBefore = b.mass;
  const speedBefore = b.speed;
  const temperBefore = b.temper;
  const harmBefore = b.harm;
  const heatBefore = b.heat;
  const u = noUndo();
  let other: Body | null = null;
  switch (l.principle) {
    case 'growth':
      b.mass = grown(b.mass, k);
      u.massNum = 2;
      u.massDen = 2 + k;
      break;
    case 'shrink':
      b.mass = shrunk(b.mass, k);
      u.massNum = 2 + k;
      u.massDen = 2;
      break;
    case 'lighten':
      u.den = 1 + k;
      break;
    case 'weigh':
      u.num = 1 + k;
      break;
    case 'haste':
      u.speed = k;
      break;
    case 'slow':
      u.speed = -k;
      break;
    case 'mend':
      heal(s, b, HOOK.harmStep * k);
      u.harm = b.harm - harmBefore;
      break;
    case 'wither':
      hurt(s, b, HOOK.harmStep * k, 'wither');
      u.harm = b.harm - harmBefore;
      break;
    case 'heat':
    case 'freeze': {
      u.heat = (l.principle === 'heat' ? 1 : -1) * HOOK.heatStep * k;
      if (l.principle === 'freeze') u.speed = -k;
      b.heat += u.heat;
      // 10 harm for each whole 10 °C past its range this landing takes it to, beyond what it was already past.
      const n = Math.floor(past(b, b.heat) / HOOK.pastStep) - Math.floor(past(b, heatBefore) / HOOK.pastStep);
      if (n > 0) hurt(s, b, n * HOOK.pastHarm, l.principle === 'heat' ? 'heat' : 'cold');
      break;
    }
    case 'spark':
      hurt(s, b, HOOK.sparkStep * k, 'spark');
      if (b.id === s.scientist.body) letGo(s);
      break;
    case 'swap':
      other = nearestMind(s, b);
      if (!other) return null;
      exchangeMinds(s, b, other);
      u.swapWith = other.id;
      break;
    case 'set':
      u.heldFast = true;
      break;
    case 'drain':
      u.asleep = true;
      break;
    case 'hide':
      u.unseen = true;
      break;
    case 'enrage':
      u.temper = HOOK.temperStep * k;
      break;
    case 'pacify':
      u.temper = -HOOK.temperStep * k;
      break;
    default:
      return null;
  }
  u.mass = b.mass - massBefore;
  u.massAfter = b.mass;
  // Its own speed and temper, after a swap has exchanged them.
  const base = baseOf(s, b);
  // Lasting principles change the body for good; everything else is kept, to end or to stay (fixed). Spark has
  // nothing to undo.
  let effect: Effect | null = null;
  if (!(l.lasting && def.lasting) && l.principle !== 'spark') {
    const per = (def.lasting ? HOOK.fadeStepTicks : def.stepTicks) + (l.hold ?? 0);
    effect = { trial: l.trial, body: b.id, principle: l.principle, steps: k, landedAt: s.tick, until: l.lasting ? null : s.tick + per * k, check: null, visible: false, base, undo: u };
    if (l.end !== undefined) effect.end = l.end;
    if (l.kick) effect.kick = true;
    s.hook.effects.push(effect);
  }
  settle(s, b);
  // A stat already at its end (speed 10 hastened, temper 0 pacified, an unhurt body mended) shows nothing; two
  // minds alike in wits are exchanged unseen.
  let changed = true;
  if (u.speed !== 0 && u.heat === 0) changed = b.speed !== speedBefore;
  else if (u.temper !== 0) changed = b.temper !== temperBefore;
  else if (l.principle === 'mend' || l.principle === 'wither') changed = b.harm !== harmBefore;
  else if (other) changed = Math.abs(b.wits - other.wits) >= HOOK.swapSeen;
  const sign = PRINCIPLE_SIGNS[l.principle];
  const scale = sign.scale && b.scaleMass !== scaleBefore ? { a: scaleBefore, b: b.scaleMass } : null;
  const eye = eyeSees(l.principle, k) && changed;
  const visible = scale !== null || eye;
  if (effect) effect.visible = visible;
  return { body: b.id, kin: !!l.kin, principle: l.principle, sign: sign.sign, steps: k, eye, visible, scale, massChanged: b.mass !== massBefore, massBefore, other: other?.id ?? null };
}

/** An effect ends: what it changed is undone, and what has landed since is kept. Returns the scale's readings if they moved. */
export function endEffect(s: GameState, e: Effect): { a: number; b: number } | null {
  s.hook.effects.splice(s.hook.effects.indexOf(e), 1);
  const b = s.bodies.find((x) => x.id === e.body);
  if (!b) return null;
  const before = b.scaleMass;
  if (e.undo.mass !== 0) b.mass = b.mass === e.undo.massAfter ? b.mass - e.undo.mass : Math.max(1, Math.floor((b.mass * e.undo.massNum) / e.undo.massDen));
  b.heat -= e.undo.heat;
  if (e.undo.harm > 0) heal(s, b, e.undo.harm);
  else if (e.undo.harm < 0) hurt(s, b, -e.undo.harm, 'wither');
  // Its own speed and temper again, then whatever the effects still in force add.
  b.speed = e.base.speed;
  b.temper = e.base.temper;
  settle(s, b);
  // A swap changes back.
  const o = e.undo.swapWith === null ? null : s.bodies.find((x) => x.id === e.undo.swapWith);
  if (o) exchangeMinds(s, b, o);
  return b.scaleMass !== before ? { a: before, b: b.scaleMass } : null;
}
