// The wick's casting (SPEC 9.7): the two spells, a spill and a pale, drawn from the flame's light that falls on her
// where she stands (sim/draw.ts, the rule of taking from a flame), never from a flame taken; when Ivaine casts in a
// fight; her call for the flame when too little of it is on her; and the spells' light in the field. A spill strikes
// by the one rule with the light drawn standing in for strength, and a pale lightens blows at anyone in it
// (sim/fight.ts `strike`, which reads `pale`). Casting takes two turns: the draw (the take) on the first, the spell on
// the second; then she rests. Numbers: content/draw.ts.

import type { LightField, LightSource } from '@html-games/light';
import { CAST, PALE, SHY, SPILL, TAKES } from '../content/draw.ts';
import { FIGHTING, ORDERS } from '../content/party.ts';
import { type Body, frighten } from './body.ts';
import { creatureOf, seenCreatures } from './creatures.ts';
import { drawable, takeFrom } from './draw.ts';
import { strike } from './fight.ts';
import { flames } from './light.ts';
import { giveOrder, mayCall, openNear, speak } from './orders.ts';
import { apart, danger, memberOf } from './party.ts';
import type { GameState } from './state.ts';

export type Spell = 'spill' | 'pale';

export interface Cast {
  /**
   * A cast under way: who, which spell, the flame items drawn on, and the mark's body (-1: none); the turn the draw
   * began (`at`), and the spell's `power` from the light drawn then (the strength scale).
   */
  drawing: { by: number; spell: Spell; items: number[]; target: number; at: number; power: number } | null;
  /** The last spill thrown, from (x0, y0) to (x1, y1), on `turn`: its light lies along that way for the turn after. */
  spill: { by: number; target: number; x0: number; y0: number; x1: number; y1: number; turn: number } | null;
  /**
   * A pale standing while `s.turn < until`, centred on (x, y), a step wide. `power` is the light drawn, on the
   * strength scale a blow's `power` is on (sim/fight.ts): `strike` lightens a blow at anyone in it by that.
   */
  pale: { by: number; x: number; y: number; until: number; power: number } | null;
  /** The turn from which she may draw again: she rests `CAST.rest` turns after each cast. */
  ready: number;
  /** The turn she last tried with no flame's light on her (-1: never): not again for `CAST.retry` turns. */
  tried: number;
  /**
   * The turn she last said the flame beside her gives only a spark (-1: never): not again for `ORDERS.quiet` turns,
   * as an order isn't given again.
   */
  spark: number;
}

export type CastEvent =
  /** She begins to draw. */
  | { kind: 'drawing'; body: number; spell: Spell; items: number[]; why: string }
  /** Thrown or set. */
  | { kind: 'cast'; body: number; spell: Spell; items: number[]; target: number; why: string }
  /** She tried, and no flame's light was on her. */
  | { kind: 'nothing'; body: number; why: string };

export function newCast(): Cast {
  return { drawing: null, spill: null, pale: null, ready: 0, tried: -1, spark: -1 };
}

// ---- What the light drawn is worth ----

/** A spill's power from the light taken (`SPILL`): 0 when nothing was taken. */
export function spillPower(took: number): number {
  if (took <= 0) return 0;
  return Math.max(SPILL.least, Math.min(SPILL.most, Math.floor((took - SPILL.floor) / SPILL.per)));
}

/** A pale's power from the light taken (`PALE`): 0 when nothing was taken. */
export function palePower(took: number): number {
  if (took <= 0) return 0;
  return Math.max(PALE.least, Math.min(PALE.most, Math.floor(took / PALE.per)));
}

/** The power a spill drawn where she stands would have now (what a hard take there would get). */
export function spillHere(s: GameState, b: Body): number {
  return spillPower(Math.floor((drawable(s, b.x, b.y) * TAKES.hard) / 100));
}

// ---- The spells' light ----

/** The tiles of a straight way from (x0, y0) to (x1, y1), not the first, the last included. */
export function wayOf(x0: number, y0: number, x1: number, y1: number): { x: number; y: number }[] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  const out: { x: number; y: number }[] = [];
  // Each step rounded half up, the same both ways along.
  for (let k = 1; k <= n; k++) out.push({ x: x0 + Math.floor((2 * dx * k + n) / (2 * n)), y: y0 + Math.floor((2 * dy * k + n) / (2 * n)) });
  return out;
}

/**
 * The spill's and the pale's light, for the field (sim/light.ts `fieldOf`): the spill as a point on each tile of its
 * way for the turn after it was thrown (the turn its throw is seen), lighting the rock beside it; the pale as a weak
 * point at its centre while it stands.
 */
export function castLights(s: GameState): LightSource[] {
  const out: LightSource[] = [];
  const sp = s.cast.spill;
  if (sp && s.turn === sp.turn + 1) for (const t of wayOf(sp.x0, sp.y0, sp.x1, sp.y1)) out.push({ x: t.x, y: t.y, ...SPILL.light });
  const pl = s.cast.pale;
  if (pl && s.turn < pl.until) out.push({ x: pl.x, y: pl.y, ...PALE.light });
  return out;
}

// ---- Casting ----

/** The creatures she could throw a spill at: seen by her, on their feet, a danger, within `SPILL.range`; nearest first, then by id. */
function marks(s: GameState, field: LightField, b: Body): Body[] {
  return seenCreatures(s, field, b.id)
    .filter((c) => apart(b, c) <= SPILL.range && danger(s, c))
    .sort((x, y) => apart(b, x) - apart(b, y) || x.id - y.id);
}

/** Which line tells a draw: on the hireling's flame (held or hooked), or one set down. */
function drawLine(s: GameState, items: number[]): string {
  const yours = items.some((i) => {
    const at = s.items[i]!.at;
    return at.on !== 'floor' && at.body === s.hireling.body;
  });
  return yours ? 'draw.drawing.yours' : 'draw.drawing.set';
}

/** She begins to draw: the take now (a hard one for a spill, a light one for a pale), the spell next turn. */
function beginDraw(s: GameState, b: Body, spell: Spell, target: number): void {
  const took = takeFrom(s, b.x, b.y, spell === 'spill' ? TAKES.hard : TAKES.light, b.id);
  const items = took.from.map((f) => f.item);
  const power = spell === 'spill' ? spillPower(took.took) : palePower(took.took);
  s.cast.drawing = { by: b.id, spell, items, target, at: s.turn, power };
  s.events.push({ kind: 'drawing', body: b.id, spell, items, why: drawLine(s, items) });
}

/**
 * A draw under way, at the start of the party's turn: on its last turn the spell is thrown or set. A spill goes at its
 * mark if she still sees it within range, else the nearest she does; with none, it is lost. Down, dead, or come round,
 * it comes to nothing. True while she is still drawing (her turn is taken).
 */
export function finishCast(s: GameState, field: LightField): boolean {
  const d = s.cast.drawing;
  if (!d) return false;
  if (s.turn - d.at < CAST.turns - 1) return true;
  s.cast.drawing = null;
  const b = s.bodies[d.by]!;
  if (b.dead || b.down || b.cameRound) return false;
  s.cast.ready = s.turn + 1 + CAST.rest;
  if (d.spell === 'pale') {
    speak(s, b.id, 'pale');
    s.cast.pale = { by: b.id, x: b.x, y: b.y, until: s.turn + 1 + PALE.turns, power: d.power };
    s.events.push({ kind: 'cast', body: b.id, spell: 'pale', items: d.items, target: -1, why: 'draw.cast.pale' });
    return true;
  }
  const seen = marks(s, field, b);
  const t = seen.find((c) => c.id === d.target) ?? seen[0];
  if (!t) {
    speak(s, b.id, 'lost');
    return true;
  }
  speak(s, b.id, 'spill');
  s.cast.spill = { by: b.id, target: t.id, x0: b.x, y0: b.y, x1: t.x, y1: t.y, turn: s.turn };
  s.events.push({ kind: 'cast', body: b.id, spell: 'spill', items: d.items, target: t.id, why: 'draw.cast.spill' });
  strike(s, field, b, t, { power: d.power });
  // Light thrown: a shy creature struck, or passed within a step of, is frightened.
  const way = wayOf(b.x, b.y, t.x, t.y);
  for (const c of s.creatures) {
    const cb = s.bodies[c.body]!;
    if (cb.dead || !SHY.includes(c.kind)) continue;
    if (cb.id === t.id || way.some((p) => apart(p, cb) <= 1)) frighten(s, cb, SPILL.fright);
  }
  return true;
}

/**
 * Ivaine's turn in a fight (SPEC 9.7), once she is free and can see to it: a pale when a creature (of `foes`, the ones
 * any of them sees) is within `FIGHTING.close` of her, or someone beside her has just been struck by one, and none
 * stands; else a spill at the nearest creature she sees within range. She draws only when the light on her is worth
 * more than a spark, and not while resting. With nothing on her at all she tries, nothing comes, she says so, and the
 * turn is lost (not again for `CAST.retry` turns). With too little, she calls the flame over (the Closer order in her
 * words) if no order stands, it isn't too soon, and no open flame burns beside her already. With an open flame beside
 * her that is worth only a spark as it burns (not shrunk by a draw), she says so now and then: a line, not an order.
 * True if her turn is taken.
 */
export function wickTurn(s: GameState, field: LightField, b: Body, foes: Body[]): boolean {
  if (b.cameRound) return false;
  const seen = marks(s, field, b);
  const pale = s.cast.pale !== null && s.turn < s.cast.pale.until;
  const close = foes.some((c) => apart(c, b) <= FIGHTING.close);
  const hurtBeside = s.bodies.some(
    (o) => !o.dead && !creatureOf(s, o.id) && !memberOf(s, o.id)?.up && apart(o, b) <= 1 && o.struckAt >= s.turn - FIGHTING.hurt && o.struckBy >= 0 && creatureOf(s, o.struckBy) !== null,
  );
  const spell: Spell | null = !pale && (close || hurtBeside) ? 'pale' : seen.length > 0 ? 'spill' : null;
  if (!spell || s.turn < s.cast.ready) return false;
  if (spillHere(s, b) >= SPILL.worth) {
    beginDraw(s, b, spell, spell === 'spill' ? seen[0]!.id : -1);
    return true;
  }
  if (drawable(s, b.x, b.y) === 0 && (s.cast.tried < 0 || s.turn - s.cast.tried >= CAST.retry)) {
    s.cast.tried = s.turn;
    s.events.push({ kind: 'nothing', body: b.id, why: 'draw.nothing' });
    speak(s, b.id, 'nothing');
    return true;
  }
  if (!openNear(s, b, 1)) {
    if (seen.length > 0 && mayCall(s)) giveOrder(s, 'closer', b, 'party.stop.order', true);
    return false;
  }
  // The flame beside her already: shrunk by her own draw, it must come back; a spark as it burns, she says so.
  const beside = flames(s).filter((f) => f.power > 0 && f.trim.hood === 'open' && apart(f, b) <= 1);
  if (beside.every((f) => f.shrunk === 0) && (s.cast.spark < 0 || s.turn - s.cast.spark >= ORDERS.quiet)) {
    s.cast.spark = s.turn;
    speak(s, b.id, 'spark');
  }
  return false;
}
