// How a device works (SPEC 10.7), on whole numbers, rounding down: the principle (an odd number of inverts gives
// the opposite), the steps (the dose, two more for each amplify, two less for each damp), what the target reads (a
// body principle loses a step over 100 kg and two over 1,000 kg; a mind principle one on wits 2 or under), spread
// (SPEC 10.9: a step either way, 1 in 6 each), the 0-to-6 clamp; then the effect a step (SPEC 10.4) on the body's
// fields. Passing effects are kept in `hook.effects` to be undone exactly; lasting ones stack.

import { clamp, nextInt, type RngState } from '@html-games/core';
import { HOOK } from '../../content/hook.ts';
import { PRINCIPLES, type PrincipleId } from '../../content/principles.ts';
import { eyeSees, PRINCIPLE_SIGNS, type SignId } from '../../content/signs.ts';
import type { Body } from '../body.ts';
import type { GameState } from '../state.ts';
import type { Effect, Landing, Undo } from './types.ts';

/** Step 1: the core's principle, or its opposite for an odd number of inverts. */
export function principleFor(core: PrincipleId, inverts: number): PrincipleId {
  return inverts % 2 === 1 ? PRINCIPLES[core].opposite : core;
}

/** Step 2: the dose, plus two for each amplify, less two for each damp (the ray adds nothing). */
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
}

function noUndo(): Undo {
  return { mass: 0, massAfter: 0, massNum: 1, massDen: 1, speed: 0, temper: 0, heat: 0, num: 1, den: 1, heldFast: false, asleep: false, unseen: false };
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
 * `hook.effects`, ending `stepTicks` a step after now (fade's 2 hours a step for a faded lasting principle).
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
  const base = baseOf(s, b);
  const u = noUndo();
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
    case 'heat':
      u.heat = HOOK.heatStep * k;
      b.heat += u.heat;
      break;
    case 'freeze':
      u.heat = -HOOK.heatStep * k;
      b.heat += u.heat;
      u.speed = -k;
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
  // Growth and shrink that last change the body for good; everything else is kept, to end or to stay (fixed).
  let effect: Effect | null = null;
  if (!(l.lasting && def.lasting)) {
    const per = def.lasting ? HOOK.fadeStepTicks : def.stepTicks;
    effect = { trial: l.trial, body: b.id, principle: l.principle, steps: k, landedAt: s.tick, until: l.lasting ? null : s.tick + per * k, check: null, visible: false, base, undo: u };
    s.hook.effects.push(effect);
  }
  settle(s, b);
  // A stat already at its end (speed 10 hastened, temper 0 pacified) shows nothing.
  const changed = u.speed !== 0 && u.heat === 0 ? b.speed !== speedBefore : u.temper !== 0 ? b.temper !== temperBefore : true;
  const sign = PRINCIPLE_SIGNS[l.principle];
  const scale = sign.scale && b.scaleMass !== scaleBefore ? { a: scaleBefore, b: b.scaleMass } : null;
  const eye = eyeSees(l.principle, k) && changed;
  const visible = scale !== null || eye;
  if (effect) effect.visible = visible;
  return { body: b.id, principle: l.principle, sign: sign.sign, steps: k, eye, visible, scale, massChanged: b.mass !== massBefore, massBefore };
}

/** An effect ends: what it changed is undone, and what has landed since is kept. Returns the scale's readings if they moved. */
export function endEffect(s: GameState, e: Effect): { a: number; b: number } | null {
  s.hook.effects.splice(s.hook.effects.indexOf(e), 1);
  const b = s.bodies.find((x) => x.id === e.body);
  if (!b) return null;
  const before = b.scaleMass;
  if (e.undo.mass !== 0) b.mass = b.mass === e.undo.massAfter ? b.mass - e.undo.mass : Math.max(1, Math.floor((b.mass * e.undo.massNum) / e.undo.massDen));
  b.heat -= e.undo.heat;
  // Its own speed and temper again, then whatever the effects still in force add.
  b.speed = e.base.speed;
  b.temper = e.base.temper;
  settle(s, b);
  return b.scaleMass !== before ? { a: before, b: b.scaleMass } : null;
}
