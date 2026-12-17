// M0's party of three (SPEC 7.9), the sim's half: who they are, made from the seed; their way in from the adit's mouth
// to the crystal and back, with a halt at the breakthrough and one at the crystal; how they walk by the light (a step a
// turn seeing well, a step in two seeing poorly, never a step into the dark, coming back to light they can see); how
// they give up in the dark and feel their way out by the wall; and the hireling's following of them (F). Their orders
// and opinion: sim/orders.ts. Numbers and words: content/party.ts, content/text/party.ts.
//
// The turn (sim/step.ts `step`): after the flames and the field, `tickParty` steps each of the three that is free on
// its way, in the order of march, moves the party on along the route, and then the orders.

import { nextInt } from '@html-games/core';
import type { LightField } from '@html-games/light';
import { ATTRIBUTES, type Attribute } from '../content/body.ts';
import { KINDS } from '../content/deep.ts';
import { SEE } from '../content/light.ts';
import { FILE, HALTS, MEMBERS, OPINION, ORDERS, type OrderKind, PACE, PATIENCE, ROLL, type Tone, WAY, type Who } from '../content/party.ts';
import { type Body, makeBody } from './body.ts';
import type { Level } from './deep/level.ts';
import { skillOf } from './hireling.ts';
import { fieldOf, type Seeing, seeing, seeingFrom, sightOf } from './light.ts';
import { endHalt, giveOrder, type PartyOrder, speak, tickOrders, toneOf, withdraw } from './orders.ts';
import type { GameState } from './state.ts';
import { bodyAt, passCost, step, wayTo } from './walk.ts';

/**
 * Where the party is on its way: standing at the mouth to set off (`start`), going in to the breakthrough (`in`),
 * halted there while Aldith looks ahead (`look`), on to the crystal (`deep`), halted while Ivaine studies it
 * (`study`), back up to the mouth (`out`), feeling the way out by the wall after giving up (`lost`), or out (`home`).
 */
export type Stage = 'start' | 'in' | 'look' | 'deep' | 'study' | 'out' | 'lost' | 'home';

export interface Member {
  body: number;
  who: Who;
  /** What they think of the hireling, 0 to `OPINION.most`: never shown as a number (SPEC 7.9). */
  opinion: number;
  /** Turns in a row left in the dark (their own tile under `SEE`). */
  dark: number;
}

export interface Party {
  /** In the order of march, which is body order: 1 Aldith, 2 Bram, 3 Ivaine. */
  members: Member[];
  stage: Stage;
  /** Turns of the halt still to count. */
  halt: number;
  /** Turns in a row they couldn't go on for want of light; at their patience, they give up. */
  waiting: number;
  /** Ivaine has reached the crystal. */
  crystal: boolean;
  /** The one order standing, or null (sim/orders.ts). */
  order: PartyOrder | null;
  /** Each order, once settled, isn't given again before `until` unless things are worse than `mark`. */
  quiet: Record<OrderKind, { until: number; mark: number }>;
  /** Turns in a row each order's reason has held. */
  want: { light: number; closer: number; follow: number };
  /** Times each group of lines has been said (content/party.ts `LINES`): picks the next. */
  said: Record<string, number>;
}

// ---- Who they are ----

/** Put the three in the state, rolled on the `party` stream: ahead of the hireling just inside the mouth, Aldith in front. */
export function placeParty(s: GameState, l: Level): void {
  const r = s.rng.party;
  const members: Member[] = [];
  for (const [i, who] of FILE.entries()) {
    const attrs = {} as Record<Attribute, number>;
    for (const a of ATTRIBUTES) attrs[a] = Math.max(1, Math.min(10, MEMBERS[who].attrs[a] + nextInt(r, ROLL * 2 + 1) - ROLL));
    const body = makeBody(s.bodies.length, l.mouth.x + 1 + FILE.length - i, l.mouth.y, attrs);
    s.bodies.push(body);
    members.push({ body: body.id, who, opinion: OPINION.start + nextInt(r, OPINION.spread * 2 + 1) - OPINION.spread, dark: 0 });
  }
  const quiet = { until: 0, mark: 0 };
  s.party = {
    members,
    stage: 'start',
    halt: 1,
    waiting: 0,
    crystal: false,
    order: null,
    quiet: { light: { ...quiet }, closer: { ...quiet }, follow: { ...quiet }, wait: { ...quiet } },
    want: { light: 0, closer: 0, follow: 0 },
    said: {},
  };
}

// ---- Reading the party ----

/** Still on the way, held back by the light: not given up, not out. */
function underway(p: Party): boolean {
  return p.stage !== 'lost' && p.stage !== 'home';
}

export function standing(b: Body): boolean {
  return !b.down && !b.dead;
}

/** Steps between two tiles, a diagonal counting one. */
export function apart(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function memberOf(s: GameState, body: number): Member | null {
  return s.party.members.find((m) => m.body === body) ?? null;
}

/** The bodies of the three that are standing, in the order of march. */
export function standingMembers(s: GameState): Body[] {
  return s.party.members.map((m) => s.bodies[m.body]!).filter(standing);
}

/** Who leads: the first of the file still standing. */
export function leaderOf(s: GameState): Body | null {
  return standingMembers(s)[0] ?? null;
}

/** Aldith, who gives most orders and says the route's lines, or whoever leads in her place. */
export function chief(s: GameState): Body | null {
  const a = s.bodies[s.party.members[0]!.body]!;
  return standing(a) ? a : leaderOf(s);
}

/** What one of them thinks of the hireling, as they show it: well, plain, or sour. */
export function opinionOf(s: GameState, body: number): Tone {
  return toneOf(memberOf(s, body)?.opinion ?? OPINION.start);
}

/**
 * For the screen: each of the three in the order of march, with what they think of the hireling as a tone and how
 * well they see now (by `field`, this turn's if not given). Changes nothing.
 */
export function partyNow(s: GameState, field: LightField = fieldOf(s)): { body: number; who: Who; tone: Tone; seeing: Seeing; down: boolean; dead: boolean }[] {
  return s.party.members.map((m) => {
    const b = s.bodies[m.body]!;
    return { body: b.id, who: m.who, tone: toneOf(m.opinion), seeing: seeing(s, field, b), down: b.down, dead: b.dead };
  });
}

// ---- The way ----

/** Is tile i lit enough to be seen? */
function lit(field: LightField, i: number): boolean {
  return field.total[i]! >= SEE;
}

/** Next to rock, so a hand on the wall can feel it. */
function byWall(l: Level, i: number): boolean {
  const x = i % l.w;
  const y = (i - x) / l.w;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h || KINDS[l.kind[ny * l.w + nx]!]!.opaque) return true;
  }
  return false;
}

/** What stepping onto a tile costs this body beyond the step: another body there (go round if it can), off the wall. */
function extraFor(s: GameState, b: Body, wall: boolean): (i: number) => number {
  const w = s.level.w;
  const taken = s.bodies.filter((o) => o.id !== b.id && standing(o)).map((o) => o.y * w + o.x);
  return (i) => (taken.includes(i) ? WAY.body : 0) + (wall && !byWall(s.level, i) ? WAY.offWall : 0);
}

/** A member's goal this turn: where it heads, whether the light holds it back, and whether it keeps to the wall. Null: it stands. */
interface Goal {
  to: number | ((i: number) => boolean);
  gated: boolean;
  wall: boolean;
}

/** The tile `HALTS.look.ahead` steps on from the breakthrough toward the crystal: where Aldith goes to look. */
function lookAt(s: GameState): number {
  const l = s.level;
  const way = wayTo(s, l.breakthrough.x, l.breakthrough.y, l.crystalFront.y * l.w + l.crystalFront.x) ?? [];
  return way[Math.min(way.length, HALTS.look.ahead) - 1] ?? l.breakthrough.y * l.w + l.breakthrough.x;
}

function goalOf(s: GameState, b: Body, ahead: Body | null): Goal | null {
  const p = s.party;
  const l = s.level;
  const at = (pt: { x: number; y: number }) => pt.y * l.w + pt.x;
  const gated = underway(p);
  // The halts: only the one whose halt it is moves.
  if (p.stage === 'start') return null;
  if (p.stage === 'look') return b.id === p.members[0]!.body ? { to: lookAt(s), gated, wall: false } : null;
  if (p.stage === 'study') return b.id === p.members[2]!.body ? { to: at(l.crystalFront), gated, wall: false } : null;
  if (ahead) {
    // In the file: keep within a step of the one ahead.
    if (apart(b, ahead) <= 1) return null;
    return { to: (i) => apart({ x: i % l.w, y: Math.floor(i / l.w) }, ahead) <= 1, gated, wall: p.stage === 'lost' };
  }
  if (p.stage === 'in') return { to: at(l.breakthrough), gated, wall: false };
  if (p.stage === 'deep') return { to: at(l.crystalFront), gated, wall: false };
  if (p.stage === 'out' || p.stage === 'lost') return { to: at(l.mouth), gated, wall: p.stage === 'lost' };
  return null;
}

type Went = 'stepped' | 'there' | 'dark' | 'stuck';

/**
 * One step on toward a goal, at the pace the light allows: seeing well a step a turn, poorly a step in two. Held back
 * by the light, a body never steps into the dark; not held back (given up, or out), it feels its way where it is dark.
 */
function walkOn(s: GameState, field: LightField, b: Body, g: Goal): Went {
  const w = s.level.w;
  const shut = passCost(s, b);
  const extra = extraFor(s, b, g.wall);
  const way = wayTo(s, b.x, b.y, g.to, (i) => extra(i) + shut(i));
  if (!way) return 'stuck';
  const next = way[0];
  if (next === undefined) return 'there';
  const dx = (next % w) - b.x;
  const dy = Math.floor(next / w) - b.y;
  const here = lit(field, b.y * w + b.x);
  let pace: number;
  if (here && lit(field, next)) pace = seeingFrom(s, field, b.x, b.y, dx, dy) === 'well' ? PACE.well : PACE.poorly;
  else if (!g.gated) pace = PACE.feel;
  else if (lit(field, next)) pace = PACE.poorly;
  else return 'dark';
  // Not straight back past one it has just changed places with: it waits.
  return step(s, b, dx, dy, 0, pace) ? 'stepped' : 'there';
}

/**
 * Left behind in the dark: toward the nearest lit tile it can see that no one stands on, if any, picking its way. Not
 * steered round one it has just changed places with (`passCost`), which would turn it toward another light.
 */
function comeBack(s: GameState, field: LightField, b: Body): boolean {
  const w = s.level.w;
  const sight = sightOf(s, b.id);
  const way = wayTo(s, b.x, b.y, (i) => sight[i] === 1 && lit(field, i) && !bodyAt(s, i % w, Math.floor(i / w), b.id), extraFor(s, b, false));
  const next = way?.[0];
  if (next === undefined) return false;
  return step(s, b, (next % w) - b.x, Math.floor(next / w) - b.y, 0, PACE.poorly);
}

/** Who must go on for the party to: the leader on the way, the one whose halt it is at a halt. */
function actorOf(s: GameState): Body | null {
  const p = s.party;
  if (p.stage === 'look') return s.bodies[p.members[0]!.body]!;
  if (p.stage === 'study') return s.bodies[p.members[2]!.body]!;
  if (p.stage === 'in' || p.stage === 'deep' || p.stage === 'out') return leaderOf(s);
  return null;
}

/** Every free member a step on its way; what the one who must go on did. */
function march(s: GameState, field: LightField, actor: Body | null): { progress: boolean; dark: boolean } {
  const w = s.level.w;
  let progress = false;
  let dark = false;
  let ahead: Body | null = null;
  for (const m of s.party.members) {
    const b = s.bodies[m.body]!;
    if (!standing(b)) continue;
    const before = ahead;
    ahead = b;
    if (b.rest > 0) continue;
    const g = goalOf(s, b, before);
    const went: Went = g ? walkOn(s, field, b, g) : 'there';
    if (went !== 'stepped' && underway(s.party) && !lit(field, b.y * w + b.x)) comeBack(s, field, b);
    if (b !== actor) continue;
    // Coming back to the light isn't getting on.
    if (went === 'stepped') progress = true;
    // Looking ahead, Aldith may stop at the light's edge and look from there; anyone else held there is kept waiting.
    if (!lit(field, b.y * w + b.x) || ((went === 'dark' || went === 'stuck') && s.party.stage !== 'look')) dark = true;
  }
  return { progress, dark };
}

// ---- The turn ----

/**
 * The party's turn, once the flames have burned and the field is worked out: being left in the dark wears on what they
 * think of the hireling; each that is free steps on its way; the halts count down and the way's places are reached;
 * patience runs out in the dark; and the orders (sim/orders.ts).
 */
export function tickParty(s: GameState, field: LightField): void {
  const p = s.party;
  const w = s.level.w;
  if (!leaderOf(s)) {
    if (p.order) withdraw(s);
    return;
  }
  for (const m of p.members) {
    const b = s.bodies[m.body]!;
    if (!standing(b) || lit(field, b.y * w + b.x)) {
      m.dark = 0;
      continue;
    }
    m.dark++;
    if (m.dark % OPINION.darkEvery === 0) nudge(m, OPINION.dark);
  }
  const actor = actorOf(s);
  const went = march(s, field, actor);
  if (actor && !went.dark && haltCounts(s, field, actor)) went.progress = true;
  stageOn(s);
  if (underway(p) && p.stage !== 'start') {
    if (went.dark) p.waiting++;
    else if (went.progress) p.waiting = 0;
    const lead = leaderOf(s)!;
    if (p.waiting >= PATIENCE[opinionOf(s, lead.id)]) giveUp(s);
  }
  tickOrders(s, field);
}

/** Move an opinion by `by`, within its bounds. */
export function nudge(m: Member, by: number): void {
  m.opinion = Math.max(0, Math.min(OPINION.most, m.opinion + by));
}

/** A halt counts down on a turn its one can see where they stand (and Ivaine is at the crystal). True if it counted. */
function haltCounts(s: GameState, field: LightField, actor: Body): boolean {
  const p = s.party;
  if (p.stage !== 'look' && p.stage !== 'study') return false;
  if (!standing(actor) || !lit(field, actor.y * s.level.w + actor.x)) return false;
  if (p.stage === 'study') {
    const f = s.level.crystalFront;
    if (actor.x !== f.x || actor.y !== f.y) return false;
    if (!p.crystal) {
      p.crystal = true;
      speak(s, actor.id, 'crystal');
      giveOrder(s, 'wait', actor, 'party.stop.halt');
    }
  }
  p.halt--;
  return true;
}

/** Places reached, halts begun and ended. */
function stageOn(s: GameState): void {
  const p = s.party;
  const l = s.level;
  const lead = leaderOf(s)!;
  switch (p.stage) {
    case 'start':
      if (--p.halt <= 0) moveOff(s, 'in');
      break;
    case 'in':
      if (apart(lead, l.breakthrough) <= 1) beginHalt(s, 'look');
      break;
    case 'look':
      if (p.halt <= 0 || !standing(s.bodies[p.members[0]!.body]!)) moveOff(s, 'deep');
      break;
    case 'deep':
      if (apart(lead, l.crystalFront) <= HALTS.study.near) beginHalt(s, 'study');
      break;
    case 'study':
      if (p.halt <= 0 || !standing(s.bodies[p.members[2]!.body]!)) {
        endHalt(s);
        p.stage = 'out';
        speak(s, chief(s)!.id, 'home');
        moveOff(s, 'out');
      }
      break;
    case 'out':
    case 'lost':
      if (lead.x === l.mouth.x && lead.y === l.mouth.y) {
        p.stage = 'home';
        if (p.order) withdraw(s);
        speak(s, chief(s)!.id, 'mouth');
        stopKeep(s, 'party.stop.home');
      }
      break;
  }
}

/**
 * A halt begins: the party stands, and the one whose halt it is asks for the light to stay put (Aldith at once;
 * Ivaine once she is at the crystal and has seen it, in `haltCounts`).
 */
function beginHalt(s: GameState, stage: 'look' | 'study'): void {
  const p = s.party;
  p.stage = stage;
  p.halt = HALTS[stage].turns;
  p.waiting = 0;
  const by = s.bodies[p.members[stage === 'look' ? 0 : 2]!.body]!;
  if (!standing(by)) stopKeep(s, 'party.stop.halt');
  else if (stage === 'look') giveOrder(s, 'wait', by, 'party.stop.halt');
}

/** They move off from a halt (or the mouth): the Wait is settled, and Follow is given. */
function moveOff(s: GameState, stage: Stage): void {
  endHalt(s);
  s.party.stage = stage;
  s.party.waiting = 0;
  giveOrder(s, 'follow', chief(s)!, 'party.stop.order');
}

/** Past their patience in the dark: the goal is given up, and they make for the mouth by the wall. */
function giveUp(s: GameState): void {
  const p = s.party;
  if (p.order) withdraw(s);
  p.stage = 'lost';
  p.waiting = 0;
  speak(s, chief(s)!.id, 'giveUp');
}

// ---- Following the party (F) ----

/** End the hireling's following of the party, saying why. */
export function stopKeep(s: GameState, why: string): void {
  const h = s.bodies[s.hireling.body]!;
  if (h.order?.o !== 'keep') return;
  h.order = null;
  s.events.push({ kind: 'stopped', body: h.id, why });
}

/** A step toward a tile within `within` of `to` that no one stands on, going round bodies where it can; false if none. */
function closeUp(s: GameState, b: Body, to: Body, within: number): boolean {
  const l = s.level;
  const way = wayTo(
    s,
    b.x,
    b.y,
    (i) => {
      const x = i % l.w;
      const y = (i - x) / l.w;
      return apart({ x, y }, to) <= within && !bodyAt(s, x, y, b.id);
    },
    extraFor(s, b, false),
  );
  const next = way?.[0];
  return next !== undefined && step(s, b, (next % l.w) - b.x, Math.floor(next / l.w) - b.y, skillOf(s, b.id, 'packing'));
}

/**
 * The hireling's following of the party, a step on: within a step of the last of the file, which is where the light
 * serves the whole file best, on a tile none of them stands on, going round them where it can. It ends when the party
 * is out or no one stands; a halt and an order end it from sim/orders.ts, a wound and a flame guttering or going out as
 * any order ends.
 */
export function playKeep(s: GameState, b: Body): void {
  if (b.order?.o !== 'keep' || b.rest > 0 || !standing(b)) return;
  if (s.party.stage === 'home') return stopKeep(s, 'party.stop.home');
  const last = standingMembers(s).at(-1);
  if (!last) return stopKeep(s, 'party.stop.gone');
  if (apart(b, last) > 1) closeUp(s, b, last, 1);
}

/**
 * The hireling's standing for a Wait (sim/orders.ts): first up to within `ORDERS.file` of the nearest of them, if
 * further, then still until they are done.
 */
export function playStand(s: GameState, b: Body): void {
  if (b.order?.o !== 'stand' || b.rest > 0 || !standing(b)) return;
  let near: Body | null = null;
  for (const m of standingMembers(s)) if (!near || apart(b, m) < apart(b, near)) near = m;
  if (near && apart(b, near) > ORDERS.file) closeUp(s, b, near, ORDERS.file);
}
