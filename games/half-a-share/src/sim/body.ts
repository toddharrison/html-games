// Bodies (SPEC 6.2, 6.3, 10.2): every person and creature is one, by the same rules. Where a body is, its five
// attributes, its wounds by place, blood, breath, fear, what it is doing, and what it holds. Items are kept in
// `GameState.items` in id order; each says where it is (a hand, a belt, a pack, the floor). Going down (out cold, or
// down but awake), coming round once bound, and bleeding to death are here too (SPEC 10.5); blows and binding are
// sim/fight.ts.

import { ATTRIBUTES, type Attribute, BODY, COST, FEAR, GRADE, type Grade, type Place, WEAK_HOLDS } from '../content/body.ts';
import { type CreatureKind, CREATURES } from '../content/creatures.ts';
import { FUEL, BURN, type Height, type Hood, type Wick } from '../content/flames.ts';
import { ITEMS, type ItemName } from '../content/items.ts';
import type { GameState } from './state.ts';

export interface Wound {
  place: Place;
  grade: Grade;
  /** Bound: it bleeds no more. */
  bound: boolean;
  /** Turns since it was taken. */
  age: number;
  /** The body that gave it, or -1. */
  by: number;
}

/** How a body died (SPEC 10.4): when and where, the wound that bled most and who gave it, and who was near. */
export interface Death {
  turn: number;
  x: number;
  y: number;
  /** The body that gave that wound, or -1. */
  by: number;
  place: Place;
  grade: Grade;
  /** The living bodies within `BODY.near` steps then, people and creatures, in id order. */
  near: number[];
}

/**
 * A body's standing order, played out a step a turn until it ends or something stops it (SPEC 5.2). `light`: get
 * another light going, a step at a time (sim/flames.ts `lightPlan`), until one is lit. `keep`: follow the party,
 * keeping the light where it serves them (sim/party.ts `playKeep`). `stand`: stand still until the party's Wait is
 * done (sim/orders.ts).
 */
export type Order = { o: 'goto'; x: number; y: number } | { o: 'follow'; body: number } | { o: 'light' } | { o: 'keep' } | { o: 'stand' };

/** An action whose effect lands when its turns are done (sim/flames.ts `finishTask`; a binding, sim/fight.ts `finishBinding`). */
export type Task = { t: 'light'; item: number; from: number } | { t: 'strike'; item: number } | { t: 'fill'; item: number } | { t: 'bind'; body: number };

export interface Body {
  id: number;
  x: number;
  y: number;
  /** The tile its last step left, the turn it took it in, and how many turns that step takes (to draw the step). */
  px: number;
  py: number;
  moved: number;
  stride: number;
  /** The way it last faced: -1, 0, or 1 each. */
  fx: number;
  fy: number;
  attrs: Record<Attribute, number>;
  wounds: Wound[];
  blood: number;
  breath: number;
  winded: boolean;
  /** 0 to 100 (SPEC 6.5): shows on the body, never takes the player's hands away. */
  fear: number;
  /** The turn fear was last given a cause. */
  feared: number;
  /** Turns the action under way still takes; it can act again at 0. */
  rest: number;
  /** Whether the action under way cost breath. */
  puffed: boolean;
  order: Order | null;
  /** What the action under way does when it is done, if anything. */
  task: Task | null;
  /** Was the light on its tile under `SEE` at the last turn (SPEC 9.2: the dark's fear). */
  inDark: boolean;
  /** The last body this one changed places with, squeezing past (-1 none), and the turn: not to trade back for `SQUEEZED`. */
  traded: number;
  tradedAt: number;
  /** Down (SPEC 10.5): lying where it fell, both hands empty. Awake unless `cold`. */
  down: boolean;
  /** Out cold: it can do nothing till it comes round. */
  cold: boolean;
  /** While down: the turn its last wound (a wound or worse) was bound, from which it comes round; -1 while any still bleeds. */
  boundAt: number;
  /** It has come round from being down: it walks slowly, and doesn't strike or cast again this expedition. */
  cameRound: boolean;
  /** The bodies that bound a wound of this one while it was down (who came back for it), in the order they did. */
  tendedBy: number[];
  /** The body it last struck at, and the turn (-1: none): for a while it is busy with that one. */
  foe: number;
  foeAt: number;
  /** The body that last landed a blow on it, and the turn (-1: none): what it can strike back at unseen. */
  struckBy: number;
  struckAt: number;
  dead: boolean;
  /** How it died, once it has. */
  death: Death | null;
}

/** Where an item is. Hand 0 is the left, 1 the right. */
export type Where =
  | { on: 'floor'; x: number; y: number }
  | { on: 'hand'; body: number; hand: 0 | 1 }
  | { on: 'belt'; body: number }
  | { on: 'pack'; body: number }
  /** The belt's hook: one lantern, lit or not, both hands free (SPEC 6.3). */
  | { on: 'hook'; body: number };

/** How a flame is held and trimmed (SPEC 9.1, 9.2). Hood and wick are a lantern's; the others keep them open and ordinary. */
export interface Trim {
  height: Height;
  hood: Hood;
  wick: Wick;
  /** The way it faces (a slit's beam): its holder's while held, kept when set down. */
  fx: number;
  fy: number;
  /** Its last stretch has been told (once a flame; a lantern again after it is filled). */
  told: boolean;
}

export interface Item {
  id: number;
  kind: ItemName;
  at: Where;
  /** A flame burning (SPEC 9.1): only items that are flames. */
  lit: boolean;
  /** The party's, handed to the hireling to carry (SPEC 6.3). */
  party: boolean;
  /** Fuel left, in `BURN` units (a turn's burning is 100): a flame's life (a lantern's oil), or a flask's oil. */
  life?: number;
  /** Only on flames. */
  trim?: Trim;
  /** A flame taken from (sim/draw.ts): how far it is shrunk now, 0 to 100, and the turn it was last taken from. */
  shrunk?: number;
  taken?: number;
}

export function makeBody(id: number, x: number, y: number, attrs: Record<Attribute, number>): Body {
  return {
    id,
    x,
    y,
    px: x,
    py: y,
    moved: -1,
    stride: 1,
    fx: 1,
    fy: 0,
    attrs: { ...attrs },
    wounds: [],
    blood: BODY.blood,
    breath: maxBreath(attrs),
    winded: false,
    fear: 0,
    feared: -1,
    rest: 0,
    puffed: false,
    order: null,
    task: null,
    inDark: false,
    traded: -1,
    tradedAt: -1,
    down: false,
    cold: false,
    boundAt: -1,
    cameRound: false,
    tendedBy: [],
    foe: -1,
    foeAt: -1,
    struckBy: -1,
    struckAt: -1,
    dead: false,
    death: null,
  };
}

export function maxBreath(attrs: Record<Attribute, number>): number {
  return BODY.breathBase + attrs.endurance * BODY.breathPer;
}

/** The attributes as plain numbers for a new body: every one at `n`. */
export function evenAttrs(n: number): Record<Attribute, number> {
  const out = {} as Record<Attribute, number>;
  for (const a of ATTRIBUTES) out[a] = n;
  return out;
}

// ---- Items ----

/** What body `b` holds in hand `hand`, or null. */
export function inHand(s: GameState, b: number, hand: 0 | 1): Item | null {
  for (const it of s.items) if (it.at.on === 'hand' && it.at.body === b && it.at.hand === hand) return it;
  return null;
}

export function onBelt(s: GameState, b: number): Item[] {
  return s.items.filter((it) => it.at.on === 'belt' && it.at.body === b);
}

export function inPack(s: GameState, b: number): Item[] {
  return s.items.filter((it) => it.at.on === 'pack' && it.at.body === b);
}

/** A new item, at full: a flame with its whole life (a lantern a fill of oil), held carried, open, ordinary; a full flask. */
export function addItem(s: GameState, kind: ItemName, at: Where, party = false, lit = false): Item {
  const it: Item = { id: s.items.length, kind, at, lit, party };
  if (kind in FUEL) it.life = FUEL[kind as keyof typeof FUEL] * BURN;
  if ('flame' in ITEMS[kind]) it.trim = { height: 'carried', hood: 'open', wick: 'ordinary', fx: 1, fy: 0, told: false };
  s.items.push(it);
  return it;
}

/** A free hand that can hold `weight` grams: the right first (the left holds the light), or null. */
export function freeHand(s: GameState, b: Body, weight: number): 0 | 1 | null {
  for (const h of [1, 0] as const) {
    if (inHand(s, b.id, h) || !handUsable(b, h) || (handWeak(b, h) && weight > WEAK_HOLDS)) continue;
    return h;
  }
  return null;
}

/** Grams carried: hands and belt at their weight, the pack less what packing training saves (SPEC 6.5). */
export function load(s: GameState, b: number, packing: number): number {
  let g = 0;
  let pack = 0;
  for (const it of s.items) {
    if (it.at.on === 'floor' || it.at.body !== b) continue;
    if (it.at.on === 'pack') pack += ITEMS[it.kind].weight;
    else g += ITEMS[it.kind].weight;
  }
  return g + Math.floor((pack * (100 - packing * BODY.packingSaves)) / 100);
}

export function capacity(body: Body): number {
  return BODY.loadBase + body.attrs.strength * BODY.loadPer;
}

/** Heavily loaded: every step costs more and winds (SPEC 6.3). */
export function heavy(s: GameState, body: Body, packing: number): boolean {
  return load(s, body.id, packing) * 100 >= capacity(body) * BODY.heavyAt;
}

/** Set what is in a hand down on the floor where the body is (a flame keeps facing the way its holder did). */
export function dropFromHand(s: GameState, body: Body, hand: 0 | 1): Item | null {
  const it = inHand(s, body.id, hand);
  if (!it) return null;
  it.at = { on: 'floor', x: body.x, y: body.y };
  if (it.trim) {
    it.trim.fx = body.fx;
    it.trim.fy = body.fy;
  }
  return it;
}

// ---- Wounds ----

export function downAt(body: Body): number {
  return BODY.downAt + (body.attrs.endurance >= BODY.hardy ? 1 : 0);
}

/** The worst wound in a place, or 0. */
export function worst(body: Body, place: Place): number {
  let g = 0;
  for (const w of body.wounds) if (w.place === place && w.grade > g) g = w.grade;
  return g;
}

/** Can a hand hold anything at all? (Not with a grave wound in its arm.) */
export function handUsable(body: Body, hand: 0 | 1): boolean {
  return worst(body, hand === 0 ? 'leftArm' : 'rightArm') < GRADE.grave;
}

/** Is an arm weak: nothing heavy in it, no strike with it? */
export function handWeak(body: Body, hand: 0 | 1): boolean {
  return worst(body, hand === 0 ? 'leftArm' : 'rightArm') >= GRADE.wound;
}

/** Can it walk on its legs? (No grave wound to either, nor to a creature's.) */
export function canWalk(body: Body): boolean {
  return worst(body, 'leftLeg') < GRADE.grave && worst(body, 'rightLeg') < GRADE.grave && worst(body, 'legs') < GRADE.grave;
}

/** The kind of creature a body is, or null for a person. */
function kindOf(s: GameState, body: Body): CreatureKind | null {
  return s.creatures.find((c) => c.body === body.id)?.kind ?? null;
}

/** The living bodies within `BODY.near` steps of one, people and creatures, in id order: not one of the party gone up. */
function near(s: GameState, body: Body): Body[] {
  return s.bodies.filter((o) => {
    if (o.id === body.id || o.dead || s.party.members.some((m) => m.body === o.id && m.up)) return false;
    return Math.max(Math.abs(o.x - body.x), Math.abs(o.y - body.y)) <= BODY.near;
  });
}

/** The line's key for something that happens to a body: the hireling's own (second person), or anyone else's. */
function whose(s: GameState, body: Body): 'you' | 'them' {
  return body.id === s.hireling.body ? 'you' : 'them';
}

/** Has it a wound (a wound or worse) still unbound? */
export function bleedsUnbound(body: Body): boolean {
  return body.wounds.some((w) => !w.bound && w.grade >= GRADE.wound);
}

/** Fear for a body: what a cause gives, scaled by its nerve (nerve 5 takes it as given). */
export function frighten(s: GameState, body: Body, amount: number): void {
  const felt = Math.floor((amount * (12 - body.attrs.nerve)) / 7);
  body.fear = Math.min(100, body.fear + Math.max(0, felt));
  body.feared = s.turn;
}

/** 0 calm, 1 uneasy, 2 shaking, 3 terrified: what shows on the body. */
export function fearShown(body: Body): 0 | 1 | 2 | 3 {
  if (body.fear >= FEAR.terrified) return 3;
  if (body.fear >= FEAR.shaking) return 2;
  return body.fear > 0 ? 1 : 0;
}

/**
 * Wound a body (SPEC 10.2, 10.5): the place decides what it costs. A wound or worse to an arm drops what that hand
 * held, the light included, still burning; a grave wound to the head knocks the body out cold and one to the body
 * downs it; enough wounds down it (a creature by its kind's count). A standing order is stopped, and a wound or worse
 * breaks off a binding under way. Fear follows, by the body's nerve. `by` is the body that gave it, if one did.
 */
export function hurt(s: GameState, body: Body, place: Place, grade: Grade, by = -1): void {
  if (body.dead) return;
  body.wounds.push({ place, grade, bound: false, age: 0, by });
  body.order = null;
  frighten(s, body, FEAR.wound[grade]);
  s.events.push({ kind: 'hurt', body: body.id });
  if (grade >= GRADE.wound) {
    body.boundAt = -1;
    if (body.task?.t === 'bind') {
      body.task = null;
      body.rest = 0;
    }
    if (place === 'leftArm' || place === 'rightArm') {
      const it = dropFromHand(s, body, place === 'leftArm' ? 0 : 1);
      if (it) s.events.push({ kind: 'dropped', body: body.id, item: it.id, why: `fight.dropped.${whose(s, body)}` });
    }
  }
  const kind = kindOf(s, body);
  const limit = kind ? CREATURES[kind].downAt : { grade: GRADE.wound, count: downAt(body) };
  const cold = grade === GRADE.grave && place === 'head';
  const many = body.wounds.filter((w) => w.grade >= limit.grade).length >= limit.count;
  if (cold || (grade === GRADE.grave && place === 'body') || many) goDown(s, body, cold);
}

/**
 * A body goes down: whatever it was doing is broken off and both hands let go. Told once, when it falls (or is
 * knocked cold where it lay); a person's fall frightens the people near who are awake to see it (SPEC 6.5).
 */
function goDown(s: GameState, body: Body, cold = false): void {
  const fell = !body.down;
  const knocked = cold && !body.cold;
  body.down = true;
  if (cold) body.cold = true;
  body.order = null;
  body.task = null;
  body.rest = 0;
  dropFromHand(s, body, 0);
  dropFromHand(s, body, 1);
  if (!body.dead && (fell || knocked)) s.events.push({ kind: 'down', body: body.id, cold: body.cold, why: `fight.down.${body.cold ? 'cold.' : ''}${whose(s, body)}` });
  if (!fell || kindOf(s, body)) return;
  for (const o of near(s, body)) if (!o.cold && !kindOf(s, o)) frighten(s, o, FEAR.fall);
}

/** What one wound bleeds a turn. */
function bleeds(w: Wound): number {
  if (w.bound) return 0;
  const b = w.grade === GRADE.graze ? (w.age < BODY.grazeBleeds ? BODY.bleed.graze : 0) : w.grade === GRADE.wound ? BODY.bleed.wound : BODY.bleed.grave;
  return w.place === 'body' ? b * BODY.bodyBleeds : b;
}

/** Blood lost this turn by a body's wounds. */
export function bleeding(body: Body): number {
  let n = 0;
  for (const w of body.wounds) n += bleeds(w);
  return n;
}

/** Turns added to an action by the body's state: dazed by a head wound, winded, terrified, come round, a creature's legs hurt. */
export function slowness(body: Body): number {
  let n = 0;
  if (worst(body, 'head') >= GRADE.wound) n += COST.slow;
  if (body.cameRound) n += COST.slow;
  if (worst(body, 'legs') >= GRADE.wound) n += COST.slow;
  if (body.winded) n += COST.slow;
  if (body.fear >= FEAR.terrified) n += COST.slow;
  return n;
}

/** Start an action that takes `turns` (plus the body's slowness); `puff`: it costs breath. */
export function begin(body: Body, turns: number, puff = false): void {
  body.rest = turns + slowness(body);
  body.puffed = puff;
}

/** How much of its last step a body has taken, `alpha` of the way into the next turn: 0 to 1. */
export function strideDone(s: GameState, body: Body, alpha: number): number {
  const t = (s.turn - 1 - body.moved + alpha) / body.stride;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/**
 * A body's turn passing: it bleeds, and with no blood left dies, where it is, of the wound that bled most; down with
 * every wound bound for `BODY.comesRound` turns, it comes round; its action goes on, its breath comes back or goes,
 * its fear passes.
 */
export function tickBody(s: GameState, body: Body): void {
  if (body.dead) return;
  // The wound that bleeds most now (of equals, the gravest, then the latest): what it dies of, if it dies this turn.
  let cause: Wound | null = null;
  for (const w of body.wounds) if (bleeds(w) > 0 && (!cause || bleeds(w) > bleeds(cause) || (bleeds(w) === bleeds(cause) && w.grade >= cause.grade))) cause = w;
  body.blood -= bleeding(body);
  for (const w of body.wounds) w.age++;
  if (body.blood <= 0 && cause) {
    body.blood = 0;
    body.dead = true;
    body.death = { turn: s.turn, x: body.x, y: body.y, by: cause.by, place: cause.place, grade: cause.grade, near: near(s, body).map((o) => o.id) };
    goDown(s, body);
    s.events.push({ kind: 'died', body: body.id, by: cause.by, place: cause.place, why: `fight.died.${whose(s, body)}` });
    return;
  }
  if (body.down && body.boundAt >= 0 && s.turn - body.boundAt >= BODY.comesRound) {
    body.down = false;
    body.cold = false;
    body.boundAt = -1;
    body.cameRound = true;
    s.events.push({ kind: 'cameRound', body: body.id, why: `fight.round.${whose(s, body)}` });
  }
  if (body.rest > 0) body.rest--;
  const max = maxBreath(body.attrs);
  if (body.puffed) {
    // Shaking with fear, breath goes twice as fast.
    body.breath = Math.max(0, body.breath - (body.fear >= FEAR.shaking ? 2 : 1));
    if (body.breath === 0) body.winded = true;
  } else {
    body.breath = Math.min(max, body.breath + BODY.breathBack);
  }
  if (body.rest === 0) body.puffed = false;
  if (body.winded && body.breath * 2 >= max) body.winded = false;
  if (body.feared < s.turn) body.fear = Math.max(0, body.fear - FEAR.passes);
}
