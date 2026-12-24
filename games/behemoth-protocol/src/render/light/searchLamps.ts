import type { EnemyId } from '../../content/enemies';
import { LIGHT } from '../../content/tuning';
import { SIM_DT } from '../../sim/loop';
import { hashSeed } from '../../sim/rng';
import type { World } from '../../sim/world';

/**
 * The searchlights (SPEC §11.5 "The lights" *Searchlights*; docs/features/12-searchlights.md
 * "Searchlights"): the Monolith's three on its crest and a Breach wall's on its chosen positions,
 * the picture's only. Each wanders over its own arc on its own, and when the hull comes within its
 * reach swings onto it and holds it, a little behind its movement, and eases back to its wander when
 * the hull pulls clear. A Monolith's go out when it is dead; a wall's when the position it stands on
 * is destroyed. The sim knows nothing of them: `Searchlights` follows it, stepped once after every
 * sim step (so a paused battle holds its beams still and the same battle replays the same beams),
 * from the battle's seed and the sim's state at each step. No Phaser, no clock, no randomness; the
 * light (render/light/searchlights.ts) and the lenses (render/light/searchlightView.ts) read it.
 */

/** One searchlight. */
export interface Searchlight {
  /** `search:mono:<0 to 2>` (left to right) or `search:wall:<the position's number along the wall>`. */
  readonly key: string;
  /** On the Monolith's crest, or on a wall's position. */
  readonly on: 'mono' | 'wall';
  /** Sim place of the lamp (the Monolith's move with its prow). */
  readonly x: number;
  readonly y: number;
  /** How high its light stands: a wall's over the ground there, the Monolith's over the lowest the ground goes (it stands on its own foot). */
  readonly z: number;
  /** Which way its beam points, in radians clockwise from up the screen (the sim's own angle: 0 is forward). */
  readonly aim: number;
  /** How much of its light it has: 1, and 0 for good once what carries it is gone (the Monolith dead: falling over `LIGHT.search.mono.fall`; the position destroyed: at once, the fade carrying its light out). */
  readonly level: number;
  /** Holding the hull. */
  readonly held: boolean;
}

/** The searchlights the battle holds now. */
export interface SearchLamps {
  readonly lamps: readonly Searchlight[];
}

/** One armed position of a Breach wall, as planned: its middle (sim) and what it was planned to hold (null: nothing knows, for a follower made after the wall was placed with nothing standing there). */
export interface WallSpot {
  x: number;
  y: number;
  unit: EnemyId | null;
}

/** Every armed position of the battle's Breach wall, along it (none without one), and what each was planned to hold: the objective's plan while the wall is still to be placed, else what stands there. */
export function wallSpots(w: World): WallSpot[] {
  const plan = w.terrain.fortress();
  if (!plan) return [];
  const ts = w.terrain.tileSize;
  const x = (plan.col + 0.5) * ts;
  const guns = w.objective.fortress?.guns;
  return plan.embrasures.map(([a, z], i) => {
    const y = ((a + z) / 2) * ts;
    return { x, y, unit: guns?.[i]?.id ?? w.enemies.find((e) => e.x === x && e.y === y)?.def.id ?? null };
  });
}

/**
 * Which of `n` positions along a wall carry a searchlight: one for every two, rounded up, at least
 * one and three at most; never two neighbours while the wall has another set to give; spread over
 * its width (one in each of as many equal stretches of it as there are lamps); of the sets that
 * leaves, the battle's seed picks one. A wall of three: its two ends; of four, two; of five, every
 * other.
 */
export function lampSpots(seed: number, n: number): number[] {
  if (n <= 0) return [];
  const k = Math.min(3, Math.max(1, Math.ceil(n / 2)));
  const all: number[][] = [];
  const pick = (from: number, set: number[]) => {
    if (set.length === k) all.push(set);
    else for (let i = from; i < n; i++) pick(i + 1, [...set, i]);
  };
  pick(0, []);
  const apart = all.filter((s) => s.every((v, i) => i === 0 || v - s[i - 1]! > 1));
  const some = apart.length ? apart : all;
  const spread = some.filter((s) => s.every((v, i) => Math.floor((v * k) / n) === i));
  const sets = spread.length ? spread : some;
  return sets[hashSeed(seed, 0x5ea1) % sets.length]!;
}

/** The battle's wall positions that carry a searchlight (sim places of their middles): for the dev console's lever that breaks one. */
export function lampedSpots(w: World): WallSpot[] {
  const spots = wallSpots(w);
  return lampSpots(w.seed, spots.length).map((i) => spots[i]!);
}

const RAD = Math.PI / 180;
/** An angle taken to (−π, π]. */
const wrap = (a: number) => a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A number 0 to 1 from the lamp's own seed and two more. */
const roll = (h: number, n: number, k: number) => hashSeed(h, n, k) / 2 ** 32;

/** A lamp as the follower keeps it. */
interface Lamp extends Searchlight {
  x: number;
  y: number;
  aim: number;
  level: number;
  held: boolean;
  /** Its own seed, from the battle's and its key. */
  readonly h: number;
  /** The middle of its wander's arc (radians) and how far either side it goes. */
  readonly mid: number;
  readonly half: () => number;
  /** How fast it turns now (radians a second), and what it aimed for last step (null on a step it changed what it aims for). */
  rate: number;
  goal: number | null;
  /** Its wander: the move from one resting place to the next, which it began at `start` (sim time) and ends after `span` s, then rests until `rest`; `n` counts them. */
  w: { n: number; from: number; to: number; start: number; span: number; rest: number };
  /** Gone: the Monolith dead, or its position destroyed. */
  out: boolean;
  /** A wall's: its position's middle, and the unit seen standing there (its id), once placed. */
  readonly spot: WallSpot | null;
  unit: number | null;
}

/**
 * The battle's searchlights, made with its world and stepped once after every sim step at every
 * quality (and through the attract battle's run-ahead), so where each beam points and whether it is
 * out is the same however the battle is drawn.
 */
export class Searchlights implements SearchLamps {
  readonly lamps: Lamp[] = [];
  /** The hull's middle at each of the last steps, the latest last: where a held beam aims, `LIGHT.search.lag` behind. */
  private readonly trail: { x: number; y: number }[] = [];
  /** How far into `World.events` has been read this frame, and the last event read (the list is emptied each frame). */
  private read = 0;
  private last: object | undefined;

  constructor(w: World) {
    const S = LIGHT.search;
    const t = w.time;
    if (w.monolith) {
      [-1, 0, 1].forEach((side, i) => this.lamps.push(this.make(w, `search:mono:${i}`, 'mono', side * S.mono.apart * RAD, () => S.mono.half * RAD, null, t)));
    }
    const spots = wallSpots(w);
    for (const i of lampSpots(w.seed, spots.length)) {
      const spot = spots[i]!;
      const key = `search:wall:${i}`;
      const tilt = (2 * roll(w.seed, i, 0x7417) - 1) * S.wall.tilt * RAD;
      const lamp = this.make(w, key, 'wall', Math.PI + tilt, () => S.wall.half * RAD, spot, t);
      // Made after the wall was placed, with nothing standing on its position: that position is gone already.
      if (!w.objective.fortress && spot.unit === null) [lamp.out, lamp.level] = [true, 0];
      this.lamps.push(lamp);
    }
    this.place(w);
  }

  private make(w: World, key: string, on: 'mono' | 'wall', mid: number, half: () => number, spot: WallSpot | null, t: number): Lamp {
    const h = hashSeed(w.seed, ...[...key].map((c) => c.charCodeAt(0)));
    const from = mid + (2 * roll(h, 0, 0) - 1) * half();
    const rest = t + this.linger(h, 0);
    const z = on === 'mono' ? LIGHT.search.mono.z : (LIGHT.search.wall.z as Partial<Record<EnemyId, number>>)[spot?.unit ?? 'gunEmplacement'] ?? LIGHT.search.wall.z.gunEmplacement;
    return { key, on, x: 0, y: 0, z, aim: wrap(from), level: 1, held: false, h, mid, half, rate: 0, goal: null, w: { n: 0, from, to: from, start: t, span: 0, rest }, out: false, spot, unit: null };
  }

  private linger(h: number, n: number): number {
    const [a, b] = LIGHT.search.wander.linger as [number, number];
    return a + (b - a) * roll(h, n, 1);
  }

  /** Where each lamp stands now: the Monolith's on its crest behind its prow line, a wall's at its position's front. */
  private place(w: World): void {
    const S = LIGHT.search;
    const m = w.monolith;
    const field = w.terrain.height;
    let i = 0;
    for (const l of this.lamps) {
      if (l.on === 'mono') {
        if (m) [l.x, l.y] = [m.x - S.mono.back, field / 2 + (i++ - 1) * S.mono.side];
      } else [l.x, l.y] = [l.spot!.x - S.wall.front, l.spot!.y];
    }
  }

  /** The wander's bearing at sim time `t`: from resting place to resting place, eased in and out, each move at its own pace. */
  private wander(l: Lamp, t: number): number {
    const v = l.w;
    while (t >= v.rest) {
      const half = l.half();
      const n = ++v.n;
      v.from = v.to;
      let to = l.mid + (2 * roll(l.h, n, 0) - 1) * half;
      // A move worth the name: at least a quarter of the arc's half (toward its middle, where it is short of that).
      if (Math.abs(to - v.from) < 0.25 * half) to = v.from + (v.from > l.mid ? -0.25 : 0.25) * half;
      v.to = to;
      const [p0, p1] = LIGHT.search.wander.pace as [number, number];
      const pace = (p0 + (p1 - p0) * roll(l.h, n, 2)) * RAD;
      v.start = v.rest;
      // Eased in and out, the move is at its fastest half again its mean.
      v.span = (1.5 * Math.abs(v.to - v.from)) / Math.max(pace, 1e-6);
      v.rest = v.start + v.span + this.linger(l.h, n);
    }
    if (t >= v.start + v.span) return v.to;
    const s = (t - v.start) / v.span;
    return v.from + (v.to - v.from) * s * s * (3 - 2 * s);
  }

  /** Called once after each sim step at every quality: moves each lamp with what carries it, puts out what is gone, and turns each beam by its wander or onto the hull. */
  step(w: World): void {
    const S = LIGHT.search;
    const dt = SIM_DT;
    const b = w.behemoth;
    this.trail.push({ x: b.x, y: b.y });
    if (this.trail.length > 240) this.trail.shift();
    const back = Math.min(this.trail.length - 1, Math.round(S.lag / dt));
    const was = this.trail[this.trail.length - 1 - back]!;
    this.place(w);
    this.hear(w);
    for (const l of this.lamps) {
      const own = l.on === 'mono' ? S.mono : S.wall;
      if (l.out) l.level = l.on === 'wall' ? 0 : Math.max(0, l.level - dt / S.mono.fall);
      const d = Math.hypot(b.x - l.x, b.y - l.y);
      const find = l.on === 'mono' ? S.mono.find[Number(l.key.slice(-1))]! : S.wall.find;
      const held = !l.out && !b.destroyed && d <= own.reach * (find + (l.held ? S.lose : 0));
      // The wander goes on while a beam holds the hull, so it eases back to where its search has got to.
      const search = this.wander(l, w.time);
      let goal = held ? Math.atan2(was.y - l.y, was.x - l.x) : search;
      if (l.on === 'mono') goal = clamp(wrap(goal), -S.mono.most * RAD, S.mono.most * RAD);
      // What it aims for turns of itself (the hull moving, the wander), and the beam turns with it besides closing on it.
      const along = held === l.held && l.goal !== null ? wrap(goal - l.goal) / dt : 0;
      l.held = held;
      l.goal = goal;
      const turn = S.turn * RAD;
      const want = clamp(along + wrap(goal - l.aim) / S.ease, -turn, turn);
      const swing = S.swing * RAD * dt;
      l.rate = clamp(clamp(want, l.rate - swing, l.rate + swing), -turn, turn);
      l.aim = wrap(l.aim + l.rate * dt);
      if (l.on === 'mono') l.aim = clamp(l.aim, -S.mono.most * RAD, S.mono.most * RAD);
    }
  }

  /** Puts out what is gone: the Monolith once dead; a wall's lamp once the unit standing on its position is destroyed (a lost one is not), by the frame's events. */
  private hear(w: World): void {
    const m = w.monolith;
    for (const l of this.lamps) {
      if (l.out) continue;
      if (l.on === 'mono') l.out = !!m && !m.alive;
      else if (l.unit === null) l.unit = w.enemies.find((e) => e.alive && Math.abs(e.x - l.spot!.x) < 0.5 && Math.abs(e.y - l.spot!.y) < 0.5)?.id ?? null;
    }
    const events = w.events;
    if (this.read > events.length || (this.read > 0 && events[this.read - 1] !== this.last)) this.read = 0;
    for (; this.read < events.length; this.read++) {
      const ev = events[this.read]!;
      if (ev.type !== 'enemyDestroyed' && ev.type !== 'enemyBurned') continue;
      for (const l of this.lamps) if (l.on === 'wall' && l.unit === ev.id) l.out = true;
    }
    this.last = events[this.read - 1];
  }
}
