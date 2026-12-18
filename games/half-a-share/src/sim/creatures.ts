// Creatures (SPEC 8.5, 10.5): each is a body like any other (sim/body.ts), after the hireling and the three, with a
// record of its own here: its kind, where it lives, whether it is awake, the flame it makes for and feeds on, the
// glow it carries. Wounds, blood, fear, and blows are every body's rules (sim/body.ts, sim/fight.ts), by its kind's
// numbers (content/creatures.ts). Here: where each is placed, found in the level as it is made (a tapper at a dry
// tube's dead end, snuff-moths on the roof at the glow-worms' edge), and each one's turn by this turn's light.
//   The tapper hears a body within a dozen steps and wakes; it hunts at the light's edge, never stepping into good
// light, closing on whoever is worst lit, striking whoever it can reach that isn't well lit and drawing back after;
// light on it drives it back, and fear (a wound, a spill, sudden light) sends it home for a good while; with every
// flame out it comes in and stays. The snuff-moth sees an open flame and makes for the nearest, feeds on it by the
// taking rule (sim/draw.ts) and batters the arm that holds it, carries a glow of what it ate, and full goes home to
// the roof; a flame lost to it, it circles and makes for another, or home.
// Who sees each first is told (`sighted`, the hireling's) and frightens; a tapper near and unseen is heard tapping.
// Rolled on the `creatures` stream only.

import { dijkstra, nextInt } from '@html-games/core';
import { canSee, inBeam, type LightField, type LightSource, visibleFrom } from '@html-games/light';
import { COST } from '../content/body.ts';
import { type CreatureKind, CREATURES, FIRST_SIGHT, MOTH, PLACING, TAPPER } from '../content/creatures.ts';
import { KIND, KINDS } from '../content/deep.ts';
import { begin, type Body, frighten, makeBody } from './body.ts';
import { distances, type Level, type Point } from './deep/level.ts';
import { lightGrid } from './deep/light.ts';
import { takeFrom } from './draw.ts';
import { strike } from './fight.ts';
import { type Flame, flames, seen, sightOf } from './light.ts';
import { apart } from './party.ts';
import type { GameState } from './state.ts';
import { bodyAt, canStep, ground, wayTo } from './walk.ts';

export interface Creature {
  /** Its body's id. */
  body: number;
  kind: CreatureKind;
  awake: boolean;
  /** The flame item it is on and feeding from, or -1. */
  on: number;
  /** 0 to 100: what a moth carries of what it ate, fading (always 0 for a tapper). */
  glow: number;
  /** Where it lives: a tapper's tube's dead end, a moth's roost. */
  home: Point;
  /** The people who have seen it (each frightened once, the first time), in the order they did. */
  seenBy: number[];
  /** A moth: the flame item it is making for, or -1. */
  want: number;
  /** A moth: turns left circling where it lost a flame. */
  circle: number;
  /** A moth: it has eaten its fill (its glow came to 100), and keeps to the roof until its glow is under `MOTH.hungry`. */
  full: boolean;
  /** A tapper: the light on its tile at its last turn (sudden light frightens it). */
  light: number;
  /** A tapper: steps left drawing back after a blow. */
  back: number;
  /** A tapper: frightened home until this turn (-1: it isn't). */
  shy: number;
  /** A tapper: the turn it was last heard tapping (-1: never). */
  told: number;
}

export type CreatureEvent =
  /** A creature seen by the hireling for the first time (running drops to turns). */
  | { kind: 'sighted'; body: number; why: string }
  /** Heard, unseen and near; told with no direction. */
  | { kind: 'tapping'; body: number; why: string }
  /** A moth settles on a flame. */
  | { kind: 'feeding'; body: number; item: number; why: string }
  /** Frightened back to its home. */
  | { kind: 'fled'; body: number; why: string };

/** A new creature at (x, y), living there: its body, by its kind's numbers, and its record. */
export function addCreature(s: GameState, kind: CreatureKind, x: number, y: number): Body {
  const body = makeBody(s.bodies.length, x, y, CREATURES[kind].attrs);
  body.blood = CREATURES[kind].blood;
  s.bodies.push(body);
  s.creatures.push({ body: body.id, kind, awake: false, on: -1, glow: 0, home: { x, y }, seenBy: [], want: -1, circle: 0, full: false, light: 0, back: 0, shy: -1, told: -1 });
  return body;
}

/** A body's creature record, or null for a person. */
export function creatureOf(s: GameState, body: number): Creature | null {
  return s.creatures.find((c) => c.body === body) ?? null;
}

/** The creatures, not down or dead, whose tile that body sees (lit, with no rock between: sim/light.ts `seen`), in id order. */
export function seenCreatures(s: GameState, field: LightField, body: number): Body[] {
  const sight = sightOf(s, body);
  return s.creatures.map((c) => s.bodies[c.body]!).filter((b) => !b.down && !b.dead && seen(field, sight, b.y * s.level.w + b.x));
}

// ---- Where they live ----

const open = (l: Level, i: number) => !KINDS[l.kind[i]!]!.opaque;

/**
 * The dry tubes' dead ends, longest first (then in tile order): each tube is a run of narrow cave floor off the
 * chamber's open ground (`PLACING`), its dead end the tile of it farthest from that ground, its length those steps.
 * Kept only where no water lies within `PLACING.dry` steps of the dead end and the air there is still.
 */
export function deadEnds(s: GameState): { at: Point; length: number }[] {
  const l = s.level;
  const n = l.w * l.h;
  const floor = (i: number) => l.kind[i] === KIND.floor;
  const wide: boolean[] = [];
  const openGround: Point[] = [];
  for (let i = 0; i < n; i++) {
    const x = i % l.w;
    const y = (i - x) / l.w;
    let c = 0;
    for (let dy = -PLACING.span; dy <= PLACING.span; dy++) {
      for (let dx = -PLACING.span; dx <= PLACING.span; dx++) {
        const ox = x + dx;
        const oy = y + dy;
        if (ox >= 0 && oy >= 0 && ox < l.w && oy < l.h && open(l, oy * l.w + ox)) c++;
      }
    }
    wide.push(c >= PLACING.wide);
    if (floor(i) && wide[i]) openGround.push({ x, y });
  }
  const out = distances(l, openGround, floor);
  const waters: Point[] = [];
  for (let i = 0; i < n; i++) if (l.kind[i] === KIND.water) waters.push({ x: i % l.w, y: Math.floor(i / l.w) });
  const wet = distances(l, waters, (i) => open(l, i));
  // Each tube: the narrow floor joined to a tile, 4-way; its dead end the farthest from the open ground.
  const tube = new Array<number>(n).fill(-1);
  const found: { at: Point; length: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (!floor(i) || wide[i] || tube[i]! >= 0 || out[i]! < 0) continue;
    const queue = [i];
    tube[i] = found.length;
    let end = i;
    for (let q = 0; q < queue.length; q++) {
      const t = queue[q]!;
      if (out[t]! > out[end]!) end = t;
      for (const j of [t - l.w, t + 1, t + l.w, t - 1]) {
        if (j < 0 || j >= n || Math.abs((j % l.w) - (t % l.w)) > 1 || !floor(j) || wide[j] || tube[j]! >= 0 || out[j]! < 0) continue;
        tube[j] = found.length;
        queue.push(j);
      }
    }
    found.push({ at: { x: end % l.w, y: Math.floor(end / l.w) }, length: out[end]! });
  }
  return found
    .filter((t) => {
      const i = t.at.y * l.w + t.at.x;
      return (wet[i]! < 0 || wet[i]! > PLACING.dry) && s.draught.strength[i] === 0;
    })
    .sort((a, b) => b.length - a.length || a.at.y * l.w + a.at.x - (b.at.y * l.w + b.at.x));
}

/**
 * The moths' roosts that could be: tiles of the chamber's roof with no glow-worms over them beside one that has some
 * (8-way), each with how thick the worms beside it are, in tile order.
 */
export function roosts(l: Level): { at: Point; worms: number }[] {
  const out: { at: Point; worms: number }[] = [];
  for (let y = 1; y < l.h - 1; y++) {
    for (let x = 1; x < l.w - 1; x++) {
      const i = y * l.w + x;
      if (!open(l, i) || l.glow[i]! > 0) continue;
      let worms = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) worms += l.glow[i + dy * l.w + dx]!;
      if (worms > 0) out.push({ at: { x, y }, worms });
    }
  }
  return out;
}

/**
 * Put the level's creatures where their rules say (SPEC 10.5): a tapper at the dead end of the longest dry tube, and
 * another at the next if it is long enough; snuff-moths on the roof at the glow-worms' edge, more where the worms are
 * thicker, each roost rolled (on the `creatures` stream) by how thick the worms beside it are.
 */
export function placeCreatures(s: GameState): void {
  const ends = deadEnds(s);
  ends.forEach((t, k) => {
    if (k === 0 || (k === 1 && t.length >= PLACING.second)) addCreature(s, 'tapper', t.at.x, t.at.y);
  });
  let worms = 0;
  for (const g of s.level.glow) worms += g;
  const count = Math.max(PLACING.least, Math.min(PLACING.most, Math.floor(worms / PLACING.wormsPer)));
  let free = roosts(s.level);
  for (let k = 0; k < count && free.length > 0; k++) {
    let total = 0;
    for (const r of free) total += r.worms;
    let roll = nextInt(s.rng.creatures, total);
    const pick = free.find((r) => (roll -= r.worms) < 0)!;
    addCreature(s, 'moth', pick.at.x, pick.at.y);
    free = free.filter((r) => Math.max(Math.abs(r.at.x - pick.at.x), Math.abs(r.at.y - pick.at.y)) > PLACING.apart);
  }
}

// ---- Their turn ----

/** The people below: the hireling and the party, alive, not gone up. */
function people(s: GameState): Body[] {
  return s.bodies.filter((b) => !b.dead && !creatureOf(s, b.id) && !s.party.members.some((m) => m.body === b.id && m.up));
}

/** A body moves to (x, y) (one tile or a few in the turn), the move taking a step's turns. */
function moveTo(s: GameState, b: Body, x: number, y: number): void {
  if (x === b.x && y === b.y) return;
  b.px = b.x;
  b.py = b.y;
  b.fx = Math.sign(x - b.x);
  b.fy = Math.sign(y - b.y);
  b.x = x;
  b.y = y;
  b.moved = s.turn;
  begin(b, COST.step);
  b.stride = b.rest;
}

const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/** Steps (8-way, over the ground) from (x, y) to every tile; -1 where none reaches. */
function stepsFrom(s: GameState, x: number, y: number): number[] {
  const l = s.level;
  const d = new Array<number>(l.w * l.h).fill(-1);
  d[y * l.w + x] = 0;
  const queue = [y * l.w + x];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const cx = i % l.w;
    const cy = (i - cx) / l.w;
    for (const [dx, dy] of DIRS) {
      const j = (cy + dy) * l.w + cx + dx;
      if (!ground(s, cx, cy, dx, dy) || d[j] !== -1) continue;
      d[j] = d[i]! + 1;
      queue.push(j);
    }
  }
  return d;
}

/**
 * The tapper's turn (SPEC 10.5). Asleep, it wakes when a body is within its hearing. Sudden light frightens it; fear
 * enough sends it home for a good while. Nobody within hearing, it goes home and sleeps. Light on it drives it back;
 * after a blow it draws back into the dark (not when every flame is out: then it stays in). Otherwise it strikes
 * whoever it can reach that isn't well lit (the worst lit first), or closes on whoever within hearing is worst lit
 * (then nearest), a dash of two steps when that brings it within reach to strike at once, else a step; never onto
 * good light.
 */
function tapperTurn(s: GameState, field: LightField, c: Creature, b: Body, dark: boolean): void {
  const l = s.level;
  const w = l.w;
  const lightAt = (x: number, y: number) => field.total[y * w + x]!;
  const here = lightAt(b.x, b.y);
  const hear = distances(l, [b], (i) => open(l, i));
  const near = people(s)
    .filter((p) => hear[p.y * w + p.x]! >= 0 && hear[p.y * w + p.x]! <= TAPPER.hearing)
    .sort((p, q) => lightAt(p.x, p.y) - lightAt(q.x, q.y) || hear[p.y * w + p.x]! - hear[q.y * w + q.x]! || p.id - q.id);
  const done = () => {
    c.light = lightAt(b.x, b.y);
  };
  if (!c.awake && near.length === 0) return done();
  c.awake = true;
  if (here >= TAPPER.good && here - c.light >= TAPPER.sudden) frighten(s, b, TAPPER.startle);
  if (b.fear >= TAPPER.flight && c.shy <= s.turn) {
    c.shy = s.turn + TAPPER.away;
    c.back = 0;
    s.events.push({ kind: 'fled', body: b.id, why: 'creatures.fled' });
  }
  // Free to step onto: the ground, nobody standing there, and (unless it is already in it) not good light.
  const free = (x: number, y: number, dx: number, dy: number, glare = false) => canStep(s, x, y, dx, dy) && !bodyAt(s, x + dx, y + dy, b.id) && (glare || lightAt(x + dx, y + dy) < TAPPER.good);
  if (c.shy > s.turn || near.length === 0) {
    if (b.x === c.home.x && b.y === c.home.y) {
      if (c.shy <= s.turn) c.awake = false;
      return done();
    }
    const next = wayTo(s, b.x, b.y, c.home.y * w + c.home.x, (i) => (field.total[i]! >= TAPPER.good ? TAPPER.glare : 0))?.[0];
    if (next !== undefined && !bodyAt(s, next % w, Math.floor(next / w), b.id)) moveTo(s, b, next % w, Math.floor(next / w));
    return done();
  }
  /** The free neighbour that `score` puts lowest (ties in `DIRS` order), if it beats `now`. */
  const pick = (score: (x: number, y: number) => number, now: number, glare = false): Point | null => {
    let best: Point | null = null;
    let bestScore = now;
    for (const [dx, dy] of DIRS) {
      if (!free(b.x, b.y, dx, dy, glare)) continue;
      const v = score(b.x + dx, b.y + dy);
      if (v < bestScore) {
        best = { x: b.x + dx, y: b.y + dy };
        bestScore = v;
      }
    }
    return best;
  };
  // Lit well where it stands: back to darker ground, bright or not.
  if (here >= TAPPER.good) {
    const to = pick(lightAt, here, true);
    if (to) moveTo(s, b, to.x, to.y);
    return done();
  }
  if (c.back > 0 && !dark) {
    c.back--;
    const foe = s.bodies[b.foe];
    if (foe) {
      const from = stepsFrom(s, foe.x, foe.y);
      const far = (x: number, y: number) => -(from[y * w + x]! * 1000) + lightAt(x, y);
      const to = pick(far, far(b.x, b.y));
      if (to) moveTo(s, b, to.x, to.y);
    }
    return done();
  }
  const grid = lightGrid(l);
  const target = near[0]!;
  const struck = (x: number, y: number, t: Body) => apart({ x, y }, t) <= CREATURES.tapper.blow.reach && lightAt(t.x, t.y) < TAPPER.good && canSee(grid, x, y, t.x, t.y);
  const hit = (t: Body) => {
    strike(s, field, b, t);
    begin(b, TAPPER.strike);
    if (!dark) c.back = TAPPER.back;
  };
  const now = near.find((t) => struck(b.x, b.y, t));
  if (now) {
    hit(now);
    return done();
  }
  // A dash: a step or two over free ground to where it can strike, and the blow.
  if (lightAt(target.x, target.y) < TAPPER.good) {
    for (const [ax, ay] of DIRS) {
      if (!free(b.x, b.y, ax, ay)) continue;
      const one = { x: b.x + ax, y: b.y + ay };
      let to: Point | null = struck(one.x, one.y, target) ? one : null;
      if (!to) {
        const two = DIRS.find(([bx, by]) => free(one.x, one.y, bx, by) && struck(one.x + bx, one.y + by, target));
        if (two) to = { x: one.x + two[0], y: one.y + two[1] };
      }
      if (to) {
        moveTo(s, b, to.x, to.y);
        hit(target);
        return done();
      }
    }
  }
  // A step nearer, by the way there, on ground no better than dim.
  const toward = stepsFrom(s, target.x, target.y);
  const score = (x: number, y: number) => {
    const d = toward[y * w + x]!;
    return d < 0 ? 1e9 : d * 1000 + lightAt(x, y);
  };
  const to = pick(score, toward[b.y * w + b.x]! < 0 ? 1e9 : toward[b.y * w + b.x]! * 1000);
  if (to) moveTo(s, b, to.x, to.y);
  done();
}

/** Can a moth fly from (x, y) by (dx, dy)? Into open air (over water, formations that let light by, bodies), not through rock, nor between two corners of it. */
function flight(l: Level, x: number, y: number, dx: number, dy: number): boolean {
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h || !open(l, ny * l.w + nx)) return false;
  return dx === 0 || dy === 0 || (open(l, y * l.w + nx) && open(l, ny * l.w + x));
}

/** A moth flies toward (tx, ty), up to `MOTH.speed` tiles this turn. */
function fly(s: GameState, b: Body, tx: number, ty: number): void {
  const l = s.level;
  const way = dijkstra(l.w * l.h, b.y * l.w + b.x, ty * l.w + tx, (i, step) => {
    const x = i % l.w;
    const y = (i - x) / l.w;
    for (const [dx, dy] of DIRS) if (flight(l, x, y, dx, dy)) step(i + dy * l.w + dx, dx !== 0 && dy !== 0 ? 3 : 2);
  });
  const at = way?.[Math.min(MOTH.speed, way.length) - 1];
  if (at !== undefined) moveTo(s, b, at % l.w, Math.floor(at / l.w));
}

/** The open flames a moth sees from where it is (giving light, no rock between, within its sight; a slit only from its beam), nearest first. */
function flamesSeen(s: GameState, b: Body): Flame[] {
  const l = s.level;
  const sight = visibleFrom(lightGrid(l), b.x, b.y, MOTH.sight);
  const d2 = (f: Flame) => (f.x - b.x) * (f.x - b.x) + (f.y - b.y) * (f.y - b.y);
  return flames(s)
    .filter((f) => f.power > 0 && (sight[f.y * l.w + f.x] === 1 || (f.x === b.x && f.y === b.y)) && inBeam(f, b.x, b.y))
    .sort((f, g) => d2(f) - d2(g) || f.item - g.item);
}

/**
 * The snuff-moth's turn (SPEC 10.5). Asleep on the roof, it wakes hungry at the sight of an open flame. Full, it goes
 * home and sleeps. On a flame, it keeps on it as it moves and feeds: a share of its light by the taking rule, and
 * now and then a blow at the arm that holds it. A flame it was making for or on that it can no longer see is lost: it
 * circles, then makes for the nearest it can see, or goes home.
 */
function mothTurn(s: GameState, field: LightField, c: Creature, b: Body): void {
  if (c.glow < MOTH.hungry) c.full = false;
  const sees = c.full ? [] : flamesSeen(s, b);
  if (!c.awake) {
    if (sees.length === 0) return;
    c.awake = true;
  }
  const goHome = () => {
    c.on = -1;
    c.want = -1;
    if (b.x === c.home.x && b.y === c.home.y) c.awake = false;
    else fly(s, b, c.home.x, c.home.y);
  };
  if (c.full) return goHome();
  const was = c.on >= 0 ? c.on : c.want;
  if (was >= 0 && !sees.some((f) => f.item === was)) {
    c.on = -1;
    c.want = -1;
    c.circle = MOTH.circle;
  }
  if (c.circle > 0) {
    c.circle--;
    const ways = DIRS.filter(([dx, dy]) => flight(s.level, b.x, b.y, dx, dy));
    if (ways.length > 0) {
      const [dx, dy] = ways[nextInt(s.rng.creatures, ways.length)]!;
      moveTo(s, b, b.x + dx, b.y + dy);
    }
    return;
  }
  const flame = c.on >= 0 ? sees.find((f) => f.item === c.on)! : sees[0];
  if (!flame) return goHome();
  c.want = flame.item;
  if (flame.x !== b.x || flame.y !== b.y) fly(s, b, flame.x, flame.y);
  if (flame.x !== b.x || flame.y !== b.y) {
    c.on = -1;
    return;
  }
  if (c.on !== flame.item) {
    c.on = flame.item;
    const where = flame.at.on === 'floor' ? 'set' : flame.at.body === s.hireling.body ? 'you' : 'them';
    s.events.push({ kind: 'feeding', body: b.id, item: flame.item, why: `creatures.feeding.${where}` });
  }
  const got = takeFrom(s, b.x, b.y, MOTH.share, b.id);
  c.glow = Math.min(100, c.glow + Math.floor((got.took * 100) / MOTH.fill));
  c.full = c.glow === 100;
  if (c.full || got.from.some((f) => f.item === flame.item && f.out)) c.on = -1;
  if (c.on < 0) return;
  if (flame.at.on === 'floor' || nextInt(s.rng.creatures, 100) >= MOTH.batter) return;
  const holder = s.bodies[flame.at.body]!;
  if (holder.dead) return;
  strike(s, field, b, holder, flame.at.on === 'hand' ? { aim: flame.at.hand === 0 ? 'leftArm' : 'rightArm' } : {});
}

/**
 * Who sees which creature this turn: each person the first time they see one is frightened by it (`FIRST_SIGHT`, by
 * their nerve), and the hireling's first sight of each is told (`sighted`). A tapper awake, near the hireling by open
 * ground and not seen by them, is now and then heard tapping.
 */
function sightings(s: GameState, field: LightField): void {
  const l = s.level;
  const hireling = s.hireling.body;
  for (const p of people(s)) {
    if (p.cold) continue;
    const mine = p.id === hireling;
    const listening = mine && s.creatures.some((c) => c.kind === 'tapper' && c.awake && !s.bodies[c.body]!.down && !s.bodies[c.body]!.dead);
    if (!listening && s.creatures.every((c) => c.seenBy.includes(p.id) || s.bodies[c.body]!.down || s.bodies[c.body]!.dead)) continue;
    const saw = seenCreatures(s, field, p.id);
    for (const o of saw) {
      const c = creatureOf(s, o.id)!;
      if (c.seenBy.includes(p.id)) continue;
      c.seenBy.push(p.id);
      frighten(s, p, FIRST_SIGHT[c.kind]);
      if (mine) s.events.push({ kind: 'sighted', body: o.id, why: `creatures.sighted.${c.kind}${c.awake ? '' : '.still'}` });
    }
    if (!listening) continue;
    for (const c of s.creatures) {
      const o = s.bodies[c.body]!;
      if (c.kind !== 'tapper' || !c.awake || o.down || o.dead || saw.includes(o)) continue;
      if (c.told >= 0 && s.turn - c.told < TAPPER.tapping.every) continue;
      const heard = distances(l, [o], (i) => open(l, i))[p.y * l.w + p.x]!;
      if (heard < 0 || heard > TAPPER.tapping.near || nextInt(s.rng.creatures, 100) >= TAPPER.tapping.chance) continue;
      c.told = s.turn;
      s.events.push({ kind: 'tapping', body: o.id, why: `creatures.tapping.${nextInt(s.rng.creatures, 3)}` });
    }
  }
}

/**
 * The creatures' turn, by this turn's light (in body order): a moth's glow fades; one down or dead does nothing more;
 * one still busy (a step, a blow) waits; the rest play their kind's turn. Then who sees whom, and the tapping.
 */
export function tickCreatures(s: GameState, field: LightField): void {
  if (s.creatures.length === 0) return;
  const dark = flames(s).every((f) => f.power <= 0);
  for (const c of s.creatures) {
    const b = s.bodies[c.body]!;
    if (c.kind === 'moth') c.glow = Math.max(0, c.glow - MOTH.fade);
    if (b.down || b.dead) {
      c.on = -1;
      c.want = -1;
      continue;
    }
    if (b.rest > 0) continue;
    if (c.kind === 'tapper') tapperTurn(s, field, c, b, dark);
    else mothTurn(s, field, c, b);
  }
  sightings(s, field);
}

/** The light creatures give, for the field (sim/light.ts `fieldOf`): each moth's fed glow, a weak source fading with it. */
export function creatureLights(s: GameState): LightSource[] {
  const out: LightSource[] = [];
  for (const c of s.creatures) {
    const power = Math.floor((c.glow * MOTH.light.power) / 100);
    if (power <= 0) continue;
    const b = s.bodies[c.body]!;
    out.push({ x: b.x, y: b.y, power, radius: MOTH.light.radius });
  }
  return out;
}
