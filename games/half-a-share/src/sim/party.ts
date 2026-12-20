// M0's party of three (SPEC 7.9, 10.5), the sim's half: who they are, made from the seed; their way in from the adit's
// mouth to the crystal and back, with a halt at the breakthrough and one at the crystal; how they walk by the light (a
// step a turn seeing well, a step in two seeing poorly, never a step into the dark, coming back to light they can
// see); how they give up in the dark and feel their way out by the wall; the hireling's following of them (F); how
// they fight when a creature is seen (Ivaine's casting is sim/cast.ts), bind their own and the hireling, leave the
// dead, turn for the mouth with two of three down, and wait at the mouth before going up. Their orders and opinion:
// sim/orders.ts. Numbers and words: content/party.ts, content/text/party.ts.
//
// The turn (sim/step.ts `step`): after the flames, the field, and the creatures, `tickParty` fights, binds, or steps
// each of the three that is free on its way, in the order of march, moves the party on along the route, and then the
// orders.

import { nextInt } from '@html-games/core';
import type { LightField } from '@html-games/light';
import { ATTRIBUTES, type Attribute } from '../content/body.ts';
import { KINDS } from '../content/deep.ts';
import { SEE } from '../content/light.ts';
import { CREATURES } from '../content/creatures.ts';
import { END } from '../content/fight.ts';
import { FIGHTING, FILE, HALTS, HOME, MEMBERS, OPINION, type OrderKind, PACE, PATIENCE, ROLL, TOGETHER, type Tone, WAY, type Who } from '../content/party.ts';
import { begin, bleedsUnbound, type Body, makeBody } from './body.ts';
import { finishCast, wickTurn } from './cast.ts';
import { creatureOf, seenCreatures } from './creatures.ts';
import { type Level, walkable } from './deep/level.ts';
import { bind, canStrike, strike } from './fight.ts';
import { hirelingBody, skillOf } from './hireling.ts';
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
  /** Gone up out of the Deep (SPEC 10.5): out of the game, not drawn, in nobody's way, not below. */
  up: boolean;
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
  /**
   * A fight under way (SPEC 10.5), null: none. `since` the turn it began; `last` the last turn one of them saw a
   * creature that is a danger or was struck by one; `blow` the last turn a blow passed between them and a creature
   * (-1: none yet); `foes` the creatures it has been with.
   */
  fight: { since: number; last: number; blow: number; foes: number[] } | null;
  /**
   * Creatures they have had a fight with that ended (seen off, or stood off): each makes a fight again only by
   * striking one of them or coming `FIGHTING.beside` one of them or the hireling, not each time it is seen.
   */
  watched: number[];
  /** The bodies of the three a word has been said for, dead. */
  mourned: number[];
  /** Turns they have waited at the mouth for the hireling (only turns the hireling wasn't there with them). */
  atMouth: number;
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
    members.push({ body: body.id, who, opinion: OPINION.start + nextInt(r, OPINION.spread * 2 + 1) - OPINION.spread, dark: 0, up: false });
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
    fight: null,
    watched: [],
    mourned: [],
    atMouth: 0,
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

/** The bodies of the three that are standing (and haven't gone up), in the order of march. */
export function standingMembers(s: GameState): Body[] {
  return s.party.members.filter((m) => !m.up).map((m) => s.bodies[m.body]!).filter(standing);
}

/** Who leads: the first of the file still standing. */
export function leaderOf(s: GameState): Body | null {
  return standingMembers(s)[0] ?? null;
}

/** Aldith, who gives most orders and says the route's lines, or whoever leads in her place. */
export function chief(s: GameState): Body | null {
  const a = s.bodies[s.party.members[0]!.body]!;
  return standing(a) && !s.party.members[0]!.up ? a : leaderOf(s);
}

/** What one of them thinks of the hireling, as they show it: well, plain, or sour. */
export function opinionOf(s: GameState, body: number): Tone {
  return toneOf(memberOf(s, body)?.opinion ?? OPINION.start);
}

/**
 * For the screen: each of the three in the order of march, with what they think of the hireling as a tone and how
 * well they see now (by `field`, this turn's if not given). Changes nothing.
 */
export function partyNow(s: GameState, field: LightField = fieldOf(s)): { body: number; who: Who; tone: Tone; seeing: Seeing; down: boolean; dead: boolean; up: boolean }[] {
  return s.party.members.map((m) => {
    const b = s.bodies[m.body]!;
    return { body: b.id, who: m.who, tone: toneOf(m.opinion), seeing: seeing(s, field, b), down: b.down, dead: b.dead, up: m.up };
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
  // A moth is in nobody's way: they walk through it as anyone may.
  const taken = s.bodies.filter((o) => o.id !== b.id && standing(o) && !CREATURES[creatureOf(s, o.id)?.kind ?? 'tapper'].flies).map((o) => o.y * w + o.x);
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
  // The leader keeps the file together while one of them has come round and walks slowly (those behind them too).
  const file = standingMembers(s);
  if (!ahead && file.some((o) => o.cameRound) && file.some((o) => apart(o, b) > TOGETHER)) return null;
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
    if (!standing(b) || m.up) continue;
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
 * think of the hireling; a word for any of them newly dead; the fight begun, carried on, or over (SPEC 10.5); with two
 * of three down, the goal given up; a spell under way thrown; their own bound and waited for, and the hireling bound
 * by one who thinks plainly or well of them; and otherwise each that is free steps on its way, the halts count down
 * and the way's places are reached, and patience runs out in the dark. At the mouth they wait for the hireling and go
 * up. Then the orders (sim/orders.ts).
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
    if (!standing(b) || m.up || lit(field, b.y * w + b.x)) {
      m.dark = 0;
      continue;
    }
    m.dark++;
    if (m.dark % OPINION.darkEvery === 0) nudge(m, OPINION.dark);
  }
  mourn(s);
  const foes = foesSeen(s, field);
  const fighting = tickFight(s, foes);
  turnHome(s, fighting);
  // A spell under way: thrown or set on its last turn, which is the caster's turn.
  const caster = s.cast.drawing?.by ?? -1;
  const casting = finishCast(s, field);
  const care = foes.length > 0 ? [] : carePlan(s, field);
  for (const m of p.members) {
    const b = s.bodies[m.body]!;
    if (!standing(b) || m.up || b.rest > 0 || b.task || (casting && b.id === caster)) continue;
    const job = care.find((j) => j.by === b.id);
    if (job) tend(s, field, b, s.bodies[job.of]!);
    else if (fighting) fightTurn(s, field, b, m.who, foes);
  }
  // A blow this turn between any of them and a creature, either way (the creatures' turn came first).
  if (p.fight && s.events.some((e) => (e.kind === 'struck' || e.kind === 'missed') && (creatureOf(s, e.body) || creatureOf(s, e.target)))) p.fight.blow = s.turn;
  if (!fighting && care.length === 0 && !waitingForOwn(s)) {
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
    if (p.stage === 'home') goUp(s);
  }
  tickOrders(s, field);
}

// ---- The fight (SPEC 10.5) ----

/**
 * Is this creature a danger to them: awake, and coming at them (a tapper hunting, not frightened home; a moth making
 * for a flame or on one) or within `FIGHTING.near` of one of them or the hireling. A moth asleep on the roof across
 * the chamber, or a tapper gone home, is something to look at, not a fight. One they have had a fight with already
 * (`Party.watched`) is a danger only `FIGHTING.beside` one of them or the hireling (or striking, which is a fight).
 */
export function danger(s: GameState, b: Body): boolean {
  const c = creatureOf(s, b.id);
  if (!c || !c.awake || b.down || b.dead) return false;
  const us = [hirelingBody(s), ...standingMembers(s)].filter((o) => !o.dead);
  if (s.party.watched.includes(b.id)) return us.some((o) => apart(o, b) <= FIGHTING.beside);
  const coming = c.kind === 'tapper' ? c.shy <= s.turn : !c.full && (c.on >= 0 || c.want >= 0);
  return coming || us.some((o) => apart(o, b) <= FIGHTING.near);
}

/** The creatures any of the three standing sees now that are a danger to them, in id order. */
function foesSeen(s: GameState, field: LightField): Body[] {
  const out: Body[] = [];
  for (const b of standingMembers(s)) for (const c of seenCreatures(s, field, b.id)) if (!out.includes(c) && danger(s, c)) out.push(c);
  return out.sort((a, b) => a.id - b.id);
}

/**
 * A fight begins when one of them sees a creature that is a danger or one strikes them: the leader calls it, and a
 * Wait or Follow standing is dropped (the march and any halt stop while it lasts). It ends once none has been seen,
 * and none has struck, for `FIGHTING.calm` turns (the leader says so); or, stood off, when no blow has passed for
 * `FIGHTING.standoff` turns (the leader says they go on, watchful). Either way they go on, and the creatures it was
 * with are watched (`Party.watched`). True while it lasts.
 */
function tickFight(s: GameState, foes: Body[]): boolean {
  const p = s.party;
  const struck = standingMembers(s).find((b) => b.struckAt === s.turn && creatureOf(s, b.struckBy) !== null);
  if (foes.length > 0 || struck) {
    if (!p.fight) {
      p.fight = { since: s.turn, last: s.turn, blow: -1, foes: [] };
      const first = foes[0] ? creatureOf(s, foes[0].id)!.kind : 'dark';
      speak(s, chief(s)!.id, `sight.${first}`);
      if (p.order?.kind === 'wait' || p.order?.kind === 'follow') withdraw(s);
      p.waiting = 0;
    }
    p.fight.last = s.turn;
    if (struck) p.fight.blow = s.turn;
    for (const c of foes) if (!p.fight.foes.includes(c.id)) p.fight.foes.push(c.id);
    if (s.turn - Math.max(p.fight.since, p.fight.blow) >= FIGHTING.standoff) endFight(s, 'watch');
  } else if (p.fight && s.turn - p.fight.last >= FIGHTING.calm) endFight(s, 'clear');
  return p.fight !== null;
}

/** The fight over, with the leader's word: the creatures it was with are watched from now on, and they go on. */
function endFight(s: GameState, word: 'clear' | 'watch'): void {
  const p = s.party;
  for (const c of p.fight!.foes) if (!p.watched.includes(c)) p.watched.push(c);
  p.fight = null;
  speak(s, chief(s)!.id, word);
  goOn(s);
}

/** After a fight they go on: a halt still to run has its Wait again; on the way, Follow (a move off). */
function goOn(s: GameState): void {
  const p = s.party;
  const halted = p.stage === 'look' ? p.members[0]! : p.stage === 'study' && p.crystal ? p.members[2]! : null;
  if (halted) {
    const by = s.bodies[halted.body]!;
    if (standing(by) && p.halt > 0) giveOrder(s, 'wait', by, 'party.stop.halt');
  } else if (p.stage === 'in' || p.stage === 'deep' || p.stage === 'out') {
    giveOrder(s, 'follow', chief(s)!, 'party.stop.order');
  }
}

/** Two of the three down or dead: whoever stands gives up the goal and turns for the mouth. */
function turnHome(s: GameState, fighting: boolean): void {
  const p = s.party;
  if (!underway(p) || p.stage === 'out') return;
  const fallen = p.members.filter((m) => !m.up && !standing(s.bodies[m.body]!)).length;
  if (fallen < 2) return;
  if (p.order) withdraw(s);
  p.stage = 'out';
  p.waiting = 0;
  speak(s, chief(s)!.id, 'turnHome');
  if (!fighting) giveOrder(s, 'follow', chief(s)!, 'party.stop.order');
}

/** A word for each of them newly dead, by whoever leads: the dead are left. */
function mourn(s: GameState): void {
  const p = s.party;
  for (const m of p.members) {
    if (!s.bodies[m.body]!.dead || p.mourned.includes(m.body)) continue;
    p.mourned.push(m.body);
    speak(s, chief(s)!.id, `dead.${m.who}`);
  }
}

/** Is this tile lit, walkable, and stood on by no one standing but `b`? */
function freeFor(s: GameState, field: LightField, b: Body, i: number): boolean {
  const w = s.level.w;
  return walkable(s.level, i) && lit(field, i) && !bodyAt(s, i % w, Math.floor(i / w), b.id);
}

/**
 * A step on toward a goal, never onto a tile in the dark on the way, nor off the ground `keep` allows
 * (in a fight, and going to bind, they walk only where they can see), at the light's pace. False: no such way, or it
 * is there.
 */
function litStep(s: GameState, field: LightField, b: Body, goal: number | ((i: number) => boolean), keep: (i: number) => boolean = () => true): boolean {
  const w = s.level.w;
  const shut = passCost(s, b);
  const extra = extraFor(s, b, false);
  // A tapper on its feet can't be stepped onto at all (sim/walk.ts `canStep`): the way goes round it.
  const blocked = (i: number) => !lit(field, i) || !keep(i);
  const way = wayTo(s, b.x, b.y, goal, (i) => extra(i) + shut(i) + (blocked(i) ? NO_WAY : 0));
  const next = way?.[0];
  if (next === undefined || way!.some(blocked)) return false;
  const dx = (next % w) - b.x;
  const dy = Math.floor(next / w) - b.y;
  return step(s, b, dx, dy, 0, seeingFrom(s, field, b.x, b.y, dx, dy) === 'well' ? PACE.well : PACE.poorly);
}

/** Cost that keeps a way off a tile it mustn't use (checked after: a way that still uses one isn't taken). */
const NO_WAY = 100000;

/** Strike at a creature within a step, if it may (the one that last struck it, else the nearest, then by id). */
function strikeNear(s: GameState, field: LightField, b: Body): boolean {
  const near = s.creatures
    .map((c) => s.bodies[c.body]!)
    .filter((c) => !c.dead && !c.down && apart(b, c) <= 1 && canStrike(s, field, b, c))
    .sort((x, y) => Number(y.id === b.struckBy) - Number(x.id === b.struckBy) || x.id - y.id);
  const t = near[0];
  if (!t) return false;
  strike(s, field, b, t);
  begin(b, FIGHTING.blow);
  return true;
}

/** The nearest of these to a body (by steps, then id), or null. */
function nearestTo(b: { x: number; y: number }, of: Body[]): Body | null {
  let out: Body | null = null;
  for (const c of of) if (!out || apart(b, c) < apart(b, out) || (apart(b, c) === apart(b, out) && c.id < out.id)) out = c;
  return out;
}

/** Ivaine, if she is alive and below: the one the other two keep by. */
function wick(s: GameState): Body | null {
  const m = s.party.members[2]!;
  const b = s.bodies[m.body]!;
  return b.dead || m.up ? null : b;
}

/**
 * One of them in a fight, free to act. In the dark: stand, and strike only at what has just struck them (sim/fight.ts
 * `canStrike` lets nothing else through). Ivaine casts (sim/cast.ts), and uses the staff on what is within a step
 * only when she doesn't. Aldith strikes what is within a step, else closes with the nearest creature she sees, onto a
 * lit tile beside it within `FIGHTING.leash` of Ivaine: she never steps into the dark and doesn't chase. Bram strikes
 * what is within a step, else keeps beside Ivaine on the side nearest the creature nearest her. One come round
 * stands.
 */
function fightTurn(s: GameState, field: LightField, b: Body, who: Who, foes: Body[]): void {
  if (b.cameRound) return;
  const w = s.level.w;
  if (!lit(field, b.y * w + b.x)) {
    strikeNear(s, field, b);
    return;
  }
  if (who === 'ivaine') {
    if (!wickTurn(s, field, b, foes)) strikeNear(s, field, b);
    return;
  }
  if (strikeNear(s, field, b)) return;
  const iv = wick(s);
  // Aldith: as near the creature she sees nearest as she can get within her leash of Ivaine, or back within it.
  if (who === 'aldith') closeIn(s, field, b, iv ?? b, iv ? FIGHTING.leash : 0, nearestTo(b, seenCreatures(s, field, b.id).filter((c) => foes.includes(c))));
  // Bram: beside Ivaine, on the side of the creature nearest her.
  else if (iv && iv.id !== b.id) closeIn(s, field, b, iv, 1, nearestTo(iv, foes));
}

/**
 * A step toward the free lit tile within `within` steps of `by` (never `by`'s own) that is nearest `threat`, by a
 * way that keeps within that ground once on it; of those, the nearest. Nothing if its own tile is as near as any it can
 * reach (with no threat: if it is within that ground already).
 */
function closeIn(s: GameState, field: LightField, b: Body, by: { x: number; y: number }, within: number, threat: Body | null): void {
  const w = s.level.w;
  const at = (i: number) => ({ x: i % w, y: Math.floor(i / w) });
  const inside = (i: number) => apart(at(i), by) <= within && (within === 0 || i !== by.y * w + by.x);
  const home = inside(b.y * w + b.x);
  const now = threat ? apart(b, threat) : 0;
  if (home && now <= 1) return;
  const keep = home ? inside : () => true;
  for (let d = 1; d <= (home ? now - 1 : w + s.level.h); d++) {
    const goal = (i: number) => inside(i) && freeFor(s, field, b, i) && (!threat || apart(at(i), threat) <= d);
    if (litStep(s, field, b, goal, keep) || !threat) return;
  }
}

// ---- Their own down, and the hireling (SPEC 10.5) ----

/**
 * Who binds whom this turn, once no creature is in sight: each of the three down with a wound unbound, by the nearest
 * of them standing and free; the hireling down with a wound unbound, by the nearest who thinks plainly or well of
 * them (one who has had enough of them doesn't come back); then each standing with a wound of their own unbound,
 * themselves. Only where a binder can get beside them by lit ground. One being bound already isn't counted again.
 */
function carePlan(s: GameState, field: LightField): { by: number; of: number }[] {
  const p = s.party;
  const plan: { by: number; of: number }[] = [];
  const h = hirelingBody(s);
  const tending = (o: Body) => s.bodies.some((x) => x.task?.t === 'bind' && x.task.body === o.id);
  const patients = [...p.members.filter((m) => !m.up).map((m) => s.bodies[m.body]!), h].filter((o) => o.down && !o.dead && bleedsUnbound(o) && !tending(o));
  for (const o of patients) {
    const free = standingMembers(s).filter((b) => b.task === null && !plan.some((j) => j.by === b.id) && (o !== h || opinionOf(s, b.id) !== 'sour'));
    const by = free
      .filter((b) => apart(b, o) <= 1 || wayBeside(s, field, b, o))
      .sort((x, y) => apart(x, o) - apart(y, o) || x.id - y.id)[0];
    if (by) plan.push({ by: by.id, of: o.id });
  }
  for (const b of standingMembers(s)) if (b.task === null && bleedsUnbound(b) && !plan.some((j) => j.by === b.id)) plan.push({ by: b.id, of: b.id });
  return plan;
}

/** Can `b` get beside `o` over lit ground? */
function wayBeside(s: GameState, field: LightField, b: Body, o: Body): boolean {
  const w = s.level.w;
  const way = wayTo(s, b.x, b.y, (i) => apart({ x: i % w, y: Math.floor(i / w) }, o) <= 1 && freeFor(s, field, b, i), (i) => (lit(field, i) ? 0 : NO_WAY));
  return way !== null && way.every((i) => lit(field, i));
}

/** Go to the one to be bound and bind them (or one's own wound): a word as they kneel by one of theirs or the hireling. */
function tend(s: GameState, field: LightField, b: Body, o: Body): void {
  const w = s.level.w;
  if (apart(b, o) > 1) {
    litStep(s, field, b, (i) => apart({ x: i % w, y: Math.floor(i / w) }, o) <= 1 && freeFor(s, field, b, i));
    return;
  }
  if (bind(s, b, o.id, true) !== null || o.id === b.id) return;
  speak(s, b.id, o.id === s.hireling.body ? `bindYou.${opinionOf(s, b.id)}` : 'bind');
}

/**
 * Do they wait where they are for one of their own down: one being bound, or bound and coming round. With two of three
 * down that is all they wait for; with one, nothing else either, since one unbound is being seen to (`carePlan`).
 */
function waitingForOwn(s: GameState): boolean {
  return s.party.members.some((m) => {
    const o = s.bodies[m.body]!;
    return !m.up && o.down && !o.dead && (o.boundAt >= 0 || s.bodies.some((x) => x.task?.t === 'bind' && x.task.body === o.id));
  });
}

// ---- Home (SPEC 10.5, 4.3) ----

/**
 * At the mouth: they wait for the hireling `HOME.wait` turns by the tone of what they think of them together, counting
 * only turns the hireling isn't within `END.there` of the mouth; and their own still coming (any of them alive below
 * and not on their feet there) they wait for until they are. Then the leader says so and they go up: out of the game,
 * their bodies put where nothing can reach or see them.
 */
function goUp(s: GameState): void {
  const p = s.party;
  const l = s.level;
  const h = hirelingBody(s);
  const below = p.members.filter((m) => !m.up && !s.bodies[m.body]!.dead);
  if (below.length === 0) return;
  if (h.dead || apart(h, l.mouth) > END.there) p.atMouth++;
  let sum = 0;
  for (const m of below) sum += m.opinion;
  const tone = toneOf(Math.floor(sum / below.length));
  if (p.atMouth < HOME.wait[tone]) return;
  if (!below.every((m) => standing(s.bodies[m.body]!) && apart(s.bodies[m.body]!, l.mouth) <= END.there && s.bodies[m.body]!.task === null)) return;
  speak(s, chief(s)!.id, `up.${tone}`);
  for (const m of below) {
    const b = s.bodies[m.body]!;
    const out = outside(s);
    m.up = true;
    b.order = null;
    b.rest = 0;
    b.x = b.px = out.x;
    b.y = b.py = out.y;
  }
}

/**
 * A tile of rock with rock all round it that no body is on (the first, in tile order): where one gone up is put, so
 * nobody can step on, see, or light them, and no two share a tile.
 */
function outside(s: GameState): { x: number; y: number } {
  const l = s.level;
  const rock = (x: number, y: number) => x < 0 || y < 0 || x >= l.w || y >= l.h || KINDS[l.kind[y * l.w + x]!]!.opaque;
  for (let i = 0; i < l.w * l.h; i++) {
    const x = i % l.w;
    const y = (i - x) / l.w;
    let all = !s.bodies.some((b) => b.x === x && b.y === y);
    for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1 && all; dx++) all = rock(x + dx, y + dy);
    if (all) return { x, y };
  }
  return { x: 0, y: 0 };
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
        p.atMouth = 0;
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
