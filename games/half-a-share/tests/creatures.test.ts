// The creatures in the sim (M0 item 11, SPEC 10.5, 8.5): where each lives on every seed; what wakes each; the
// tapper hunting at the light's edge (never onto good light, driven back by light, home when frightened, in to stay
// when every flame is out); the snuff-moth making for the nearest open flame, losing one shut dark, out, or behind
// rock, and a candle set down as bait; feeding by the taking rule and battering the arm that holds the flame; the fed
// glow in the field; first sight and tapping; and a run with creatures replaying the same.

import { nextInt } from '@html-games/core';
import { canSee } from '@html-games/light';
import { describe, expect, it } from 'vitest';
import { GRADE } from '../src/content/body.ts';
import { FIRST_SIGHT, MOTH, PLACING, TAPPER } from '../src/content/creatures.ts';
import { KIND, KINDS } from '../src/content/deep.ts';
import { SEE } from '../src/content/light.ts';
import { TEXT } from '../src/content/text/index.ts';
import { addItem, type Body, hurt, inHand, type Item } from '../src/sim/body.ts';
import { type Command } from '../src/sim/commands.ts';
import { addCreature, type Creature, creatureLights, creatureOf, deadEnds, roosts, seenCreatures } from '../src/sim/creatures.ts';
import { distances, type Point, walkable } from '../src/sim/deep/level.ts';
import { lightGrid } from '../src/sim/deep/light.ts';
import { out } from '../src/sim/flames.ts';
import { fieldOf, flames } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { Event, GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { bodyAt, canStep, step as walkStep, wayTo } from '../src/sim/walk.ts';

const SEEDS = Array.from({ length: 60 }, (_, i) => `level-${i}`);
const idx = (s: GameState, p: Point) => p.y * s.level.w + p.x;
const at = (s: GameState, i: number): Point => ({ x: i % s.level.w, y: Math.floor(i / s.level.w) });
const open = (s: GameState) => (i: number) => !KINDS[s.level.kind[i]!]!.opaque;

function put(b: Body, p: Point): void {
  b.x = b.px = p.x;
  b.y = b.py = p.y;
}

/** A game with no creatures but those a test adds, and the party out of play: the hireling alone with a torch carried. */
function scene(seed: string): { s: GameState; h: Body; torch: Item } {
  const s = newGame({ seed, creatures: false });
  for (const m of s.party.members) s.bodies[m.body]!.dead = true;
  const h = s.bodies[0]!;
  h.attrs.nerve = 5;
  return { s, h, torch: inHand(s, 0, 0)! };
}

function rec(s: GameState, c: Body): Creature {
  return creatureOf(s, c.id)!;
}

/** A lit candle set down at p. */
function candleAt(s: GameState, p: Point): Item {
  return addItem(s, 'candle', { on: 'floor', x: p.x, y: p.y }, false, true);
}

/** Step until `done` (true) or `most` turns; the turns taken, or -1. */
function until(s: GameState, done: () => boolean, most: number): number {
  for (let t = 1; t <= most; t++) {
    step(s);
    if (done()) return t;
  }
  return -1;
}

/**
 * A tapper at its home, and `out(d)`: the tile on its way out to the crystal's front that is `d` steps from it by open
 * ground (its hearing's measure), or the last short of that.
 */
function tapperScene(seed: string): { s: GameState; h: Body; torch: Item; t: Body; way: number[]; out: (d: number) => Point } {
  const { s, h, torch } = scene(seed);
  const end = deadEnds(s)[0]!.at;
  const t = addCreature(s, 'tapper', end.x, end.y);
  const way = wayTo(s, end.x, end.y, idx(s, s.level.crystalFront))!;
  const hear = distances(s.level, [end], open(s));
  const out = (d: number) => at(s, [...way].reverse().find((i) => hear[i]! <= d)!);
  return { s, h, torch, t, way, out };
}

describe('where they live (SPEC 10.5)', () => {
  it('the same seed places the same; another seed elsewhere', () => {
    const where = (seed: string) => JSON.stringify(newGame({ seed }).creatures.map((c) => [c.kind, c.home]));
    expect(where('a')).toBe(where('a'));
    expect(where('a')).not.toBe(where('b'));
    expect(newGame({ seed: 'a', creatures: false }).creatures).toEqual([]);
  });

  it('on 60 seeds: a tapper at the dead end of the longest dry tube, another only in a second long enough; moths on the roof at the glow-worms\' edge', { timeout: 30000 }, () => {
    for (const seed of SEEDS) {
      const s = newGame({ seed });
      const l = s.level;
      const tappers = s.creatures.filter((c) => c.kind === 'tapper');
      const moths = s.creatures.filter((c) => c.kind === 'moth');
      expect(tappers.length, seed).toBeGreaterThanOrEqual(1);
      expect(tappers.length, seed).toBeLessThanOrEqual(2);
      expect(moths.length, seed).toBeGreaterThanOrEqual(1);
      expect(moths.length, seed).toBeLessThanOrEqual(PLACING.most);
      // Bodies after the hireling and the three, in record order.
      expect(s.creatures.map((c) => c.body)).toEqual(s.creatures.map((_, k) => 4 + k));
      const ends = deadEnds(s);
      const water: Point[] = [];
      for (let i = 0; i < l.kind.length; i++) if (l.kind[i] === KIND.water) water.push(at(s, i));
      const wet = distances(l, water, open(s));
      tappers.forEach((c, k) => {
        const b = s.bodies[c.body]!;
        expect(c.home).toEqual({ x: b.x, y: b.y });
        expect(ends[k]!.at, seed).toEqual(c.home);
        if (k === 1) expect(ends[1]!.length).toBeGreaterThanOrEqual(PLACING.second);
        const i = idx(s, c.home);
        // Cave floor, dry, still air, and a dead end: no floor round it farther from the chamber's open ground.
        expect(l.kind[i]).toBe(KIND.floor);
        expect(wet[i]! < 0 || wet[i]! > PLACING.dry, `${seed} dry`).toBe(true);
        expect(s.draught.strength[i]).toBe(0);
        expect(ends[k]!.length).toBeGreaterThanOrEqual(5);
      });
      if (tappers.length === 1 && ends.length > 1) expect(ends[1]!.length).toBeLessThan(PLACING.second);
      // The longest is first, and each dead end is a tube's far end: walk out of it and you come to the open chamber.
      for (let k = 1; k < ends.length; k++) expect(ends[k]!.length).toBeLessThanOrEqual(ends[k - 1]!.length);
      const edge = roosts(l);
      const roosted: Point[] = [];
      for (const c of moths) {
        const i = idx(s, c.home);
        expect(l.glow[i], `${seed} moth under no worms`).toBe(0);
        expect(edge.some((r) => r.at.x === c.home.x && r.at.y === c.home.y), `${seed} moth at the worms' edge`).toBe(true);
        for (const o of roosted) expect(Math.max(Math.abs(o.x - c.home.x), Math.abs(o.y - c.home.y))).toBeGreaterThan(PLACING.apart);
        roosted.push(c.home);
        expect(c.awake).toBe(false);
      }
    }
  });
});

describe('waking', () => {
  it('a tapper wakes at a body within its hearing through open ground, not before', () => {
    const { s, h, t } = tapperScene('wake');
    const hear = distances(s.level, [t], open(s));
    const tileAt = (d: number) => hear.findIndex((v, i) => v === d && walkable(s.level, i));
    put(h, at(s, tileAt(TAPPER.hearing + 1)));
    for (let k = 0; k < 3; k++) step(s);
    expect(rec(s, t).awake).toBe(false);
    put(h, at(s, tileAt(TAPPER.hearing)));
    step(s);
    expect(rec(s, t).awake).toBe(true);
  });

  it('a moth wakes at an open flame it can see, never one behind rock or shut dark', () => {
    const { s, h, torch } = scene('wake-moth');
    const r = roosts(s.level)[0]!.at;
    const m = addCreature(s, 'moth', r.x, r.y);
    const g = lightGrid(s.level);
    const near = (seen: boolean) =>
      s.level.kind.findIndex((_, i) => {
        const p = at(s, i);
        return walkable(s.level, i) && Math.max(Math.abs(p.x - r.x), Math.abs(p.y - r.y)) <= 6 && canSee(g, r.x, r.y, p.x, p.y) === seen;
      });
    put(h, at(s, near(false)));
    for (let k = 0; k < 3; k++) step(s);
    expect(rec(s, m).awake).toBe(false);
    // In sight, but a lantern shut dark.
    const lantern = s.items.find((i) => i.kind === 'lantern')!;
    torch.lit = false;
    torch.at = { on: 'pack', body: 0 };
    lantern.at = { on: 'hand', body: 0, hand: 0 };
    lantern.lit = true;
    lantern.trim!.hood = 'dark';
    put(h, at(s, near(true)));
    for (let k = 0; k < 3; k++) step(s);
    expect(rec(s, m).awake).toBe(false);
    lantern.trim!.hood = 'open';
    step(s);
    expect(rec(s, m).awake).toBe(true);
  });
});

describe('the tapper hunts at the light\'s edge', () => {
  it('closes on a body in good light only as far as the edge: never onto a tile that bright, never striking', { timeout: 30000 }, () => {
    for (const seed of ['edge-0', 'edge-1', 'edge-2', 'edge-3', 'edge-4', 'edge-5']) {
      const { s, h, t, out } = tapperScene(seed);
      put(h, out(10));
      const blows: Event[] = [];
      for (let k = 0; k < 40; k++) {
        const f = fieldOf(s);
        step(s);
        blows.push(...s.events.filter((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === t.id));
        expect(f.total[idx(s, t)]!, `${seed} turn ${k}: the tapper on good light`).toBeLessThan(TAPPER.good);
      }
      expect(rec(s, t).awake).toBe(true);
      expect(blows, seed).toEqual([]);
      // It stands at the edge: its next step toward the hireling would be onto good light.
      const f = fieldOf(s);
      const next = wayTo(s, t.x, t.y, idx(s, h))![0]!;
      expect(f.total[next]!, seed).toBeGreaterThanOrEqual(TAPPER.good);
    }
  });

  it('strikes one who is badly lit, then draws back into the dark', () => {
    const { s, h, torch, t, out } = tapperScene('dim');
    // A candle held low: the hireling's own tile isn't well lit.
    torch.lit = false;
    torch.at = { on: 'pack', body: 0 };
    const candle = s.items.find((i) => i.kind === 'candle')!;
    candle.at = { on: 'hand', body: 0, hand: 0 };
    candle.lit = true;
    put(h, out(8));
    expect(fieldOf(s).total[idx(s, h)]!).toBeLessThan(TAPPER.good);
    const blow = until(s, () => s.events.some((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === t.id && e.target === 0), 30);
    expect(blow).toBeGreaterThan(0);
    const d0 = Math.max(Math.abs(t.x - h.x), Math.abs(t.y - h.y));
    for (let k = 0; k < TAPPER.back + 1; k++) step(s);
    expect(Math.max(Math.abs(t.x - h.x), Math.abs(t.y - h.y))).toBeGreaterThan(d0);
  });

  it('light brought onto it drives it back', () => {
    const { s, h, t, way, out } = tapperScene('push');
    put(h, out(11));
    for (let k = 0; k < 20; k++) step(s);
    const before = { x: t.x, y: t.y };
    const home = rec(s, t).home;
    // The hireling walks the torch at it, a step a turn, back along the tube: it never stays on good light, nor steps onto it.
    let k = way.indexOf(idx(s, h));
    for (let n = 0; n < 6 && k > 0; n++) {
      const next = at(s, way[--k]!);
      if (bodyAt(s, next.x, next.y, 0) || !canStep(s, h.x, h.y, next.x - h.x, next.y - h.y)) break;
      put(h, next);
      const f = fieldOf(s);
      const was = f.total[idx(s, t)]!;
      step(s);
      if (was >= TAPPER.good) expect(f.total[idx(s, t)]!).toBeLessThan(was);
      else expect(f.total[idx(s, t)]!).toBeLessThan(TAPPER.good);
    }
    const homeward = (p: Point) => distances(s.level, [home], (i) => walkable(s.level, i))[idx(s, p)]!;
    expect(homeward({ x: t.x, y: t.y })).toBeLessThan(homeward(before));
  });

  it('a wound frightens it home, where it stays a good while', () => {
    const { s, h, t, out } = tapperScene('wound');
    put(h, out(10));
    for (let k = 0; k < 15; k++) step(s);
    expect(t.x !== rec(s, t).home.x || t.y !== rec(s, t).home.y).toBe(true);
    hurt(s, t, 'feelers', GRADE.wound);
    step(s);
    expect(s.events.some((e) => e.kind === 'fled' && e.body === t.id)).toBe(true);
    const home = until(s, () => t.x === rec(s, t).home.x && t.y === rec(s, t).home.y, 30);
    expect(home).toBeGreaterThan(0);
    const back = rec(s, t).shy;
    while (s.turn < back - 1) {
      step(s);
      expect({ x: t.x, y: t.y }).toEqual(rec(s, t).home);
    }
  });

  it('sudden strong light frightens it home', () => {
    const { s, h, torch, t, out } = tapperScene('sudden');
    torch.lit = false;
    put(h, out(10));
    for (let k = 0; k < 4; k++) step(s);
    expect(rec(s, t).awake).toBe(true);
    // A torch lit and set down beside it, all at once.
    const by = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: t.x + dx!, y: t.y + dy! })).find((p) => walkable(s.level, idx(s, p)))!;
    const lit = addItem(s, 'torch', { on: 'floor', x: by.x, y: by.y }, false, true);
    expect(lit.lit).toBe(true);
    step(s);
    expect(s.events.some((e) => e.kind === 'fled' && e.body === t.id)).toBe(true);
    expect(rec(s, t).shy).toBeGreaterThan(s.turn);
  });

  it('with every flame out it comes in, and stays in striking', () => {
    const { s, h, torch, t, out: path } = tapperScene('dark');
    put(h, path(10));
    h.blood = 100000;
    for (let k = 0; k < 15; k++) step(s);
    out(s, torch, 'hand');
    expect(flames(s).length).toBe(0);
    const came = until(s, () => Math.max(Math.abs(t.x - h.x), Math.abs(t.y - h.y)) <= 2, 30);
    expect(came).toBeGreaterThan(0);
    let blows = 0;
    for (let k = 0; k < 20; k++) {
      step(s);
      expect(Math.max(Math.abs(t.x - h.x), Math.abs(t.y - h.y)), `turn ${k}`).toBeLessThanOrEqual(2);
      blows += s.events.filter((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === t.id).length;
    }
    expect(blows).toBeGreaterThanOrEqual(15);
  });

  it('nobody squeezes past it or steps onto it; a moth is in nobody\'s way', () => {
    const { s, h } = scene('way');
    const p = { x: h.x + 1, y: h.y };
    const t = addCreature(s, 'tapper', p.x, p.y);
    expect(canStep(s, h.x, h.y, 1, 0)).toBe(false);
    expect(walkStep(s, h, 1, 0, 0)).toBe(false);
    expect(wayTo(s, h.x, h.y, (i) => i === idx(s, p))).toBeNull();
    t.dead = true;
    expect(canStep(s, h.x, h.y, 1, 0)).toBe(true);
    const m = addCreature(s, 'moth', p.x, p.y);
    expect(bodyAt(s, p.x, p.y, h.id)).toBeNull();
    expect(walkStep(s, h, 1, 0, 0)).toBe(true);
    expect({ x: h.x, y: h.y, mx: m.x, my: m.y }).toEqual({ x: p.x, y: p.y, mx: p.x, my: p.y });
  });
});

/** The seed 'fight' gallery (as tests/take.test.ts uses it): straight, still, dark but for the hireling's torch. */
const GALLERY = { x: 12, y: 22 };

describe('the snuff-moth comes to the flame', () => {
  it('makes for the nearest open flame it can see, held or set down', () => {
    for (const candleNearer of [true, false]) {
      const { s, h } = scene('fight');
      put(h, GALLERY);
      const m = addCreature(s, 'moth', GALLERY.x + 8, GALLERY.y);
      const candle = candleAt(s, { x: GALLERY.x + (candleNearer ? 5 : -2), y: GALLERY.y });
      const fed = until(s, () => s.events.some((e) => e.kind === 'feeding' && e.body === m.id), 10);
      expect(fed).toBeGreaterThan(0);
      expect(rec(s, m).on).toBe(candleNearer ? candle.id : 0);
    }
  });

  it('loses a lantern shut dark, circles, and makes for another it can see, or goes home', () => {
    for (const other of [true, false]) {
      const { s, h, torch } = scene('fight');
      put(h, GALLERY);
      torch.lit = false;
      torch.at = { on: 'pack', body: 0 };
      const lantern = s.items.find((i) => i.kind === 'lantern')!;
      lantern.at = { on: 'hand', body: 0, hand: 0 };
      lantern.lit = true;
      const m = addCreature(s, 'moth', GALLERY.x + 6, GALLERY.y);
      rec(s, m).home = { x: GALLERY.x + 9, y: GALLERY.y };
      expect(until(s, () => rec(s, m).on === lantern.id, 10)).toBeGreaterThan(0);
      lantern.trim!.hood = 'dark';
      const candle = other ? candleAt(s, { x: GALLERY.x - 3, y: GALLERY.y + 1 }) : null;
      step(s);
      expect(rec(s, m).on).toBe(-1);
      for (let k = 0; k < MOTH.circle - 1; k++) {
        step(s);
        expect(rec(s, m).want).toBe(-1);
      }
      if (candle) expect(until(s, () => rec(s, m).on === candle.id, 10)).toBeGreaterThan(0);
      else expect(until(s, () => !rec(s, m).awake, 10)).toBeGreaterThan(0);
    }
  });

  it('loses a flame put out, or behind rock', () => {
    const { s, h, torch } = scene('fight');
    put(h, GALLERY);
    const m = addCreature(s, 'moth', GALLERY.x + 6, GALLERY.y);
    expect(until(s, () => rec(s, m).on === torch.id, 10)).toBeGreaterThan(0);
    out(s, torch, 'hand');
    expect(until(s, () => !rec(s, m).awake, 20)).toBeGreaterThan(0);
    // Again, and the torch taken away round rock: out of its sight, it is lost.
    torch.lit = true;
    const n = addCreature(s, 'moth', GALLERY.x + 8, GALLERY.y);
    step(s);
    expect(rec(s, n).want).toBe(torch.id);
    const g = lightGrid(s.level);
    const hidden = s.level.kind.findIndex((_, i) => walkable(s.level, i) && !canSee(g, n.x, n.y, i % s.level.w, Math.floor(i / s.level.w)));
    put(h, at(s, hidden));
    step(s);
    expect(rec(s, n).want).toBe(-1);
    expect(rec(s, n).circle).toBeGreaterThan(0);
  });

  it('a candle set down between the roost and the hireling draws the moths off the hireling\'s flame', () => {
    const fed = (bait: boolean) => {
      const { s, h, torch } = scene('fight');
      put(h, GALLERY);
      const moths = [0, 1, 2].map((k) => addCreature(s, 'moth', GALLERY.x + 9, GALLERY.y + (k % 2)));
      const candle = bait ? candleAt(s, { x: GALLERY.x + 4, y: GALLERY.y }) : null;
      const on: number[] = [];
      for (let k = 0; k < 12; k++) {
        step(s);
        for (const m of moths) if (rec(s, m).on >= 0) on.push(rec(s, m).on);
      }
      return { torch: on.filter((i) => i === torch.id).length, candle: on.filter((i) => i === candle?.id).length };
    };
    expect(fed(false).torch).toBeGreaterThan(10);
    const bait = fed(true);
    expect(bait.torch).toBe(0);
    expect(bait.candle).toBeGreaterThan(10);
  });
});

describe('feeding by the taking rule', () => {
  /**
   * n moths on the hireling's torch, carried, in the gallery, and nothing done: the turns it burns, how it shrank, and
   * the moths' blows. Each `run` rolls on from its own place in the creatures' and the fights' streams.
   */
  function feed(run: number, n: number, most: number): { out: number; shrunk: number[]; blows: Event[] } {
    const { s, h, torch } = scene('fight');
    for (let k = 0; k < run * 7; k++) {
      nextInt(s.rng.creatures, 100);
      nextInt(s.rng.fights, 100);
    }
    put(h, GALLERY);
    h.blood = 100000;
    for (let k = 0; k < n; k++) {
      const m = addCreature(s, 'moth', GALLERY.x, GALLERY.y);
      rec(s, m).awake = true;
      rec(s, m).home = { x: GALLERY.x + 12, y: GALLERY.y };
    }
    const shrunk: number[] = [];
    const blows: Event[] = [];
    for (let t = 1; t <= most; t++) {
      step(s);
      blows.push(...s.events.filter((e) => (e.kind === 'struck' || e.kind === 'missed') && e.target === 0));
      if (!torch.lit) return { out: t, shrunk, blows };
      shrunk.push(torch.shrunk ?? 0);
    }
    return { out: -1, shrunk, blows };
  }

  it('three moths put a carried torch out in about ten turns, shrinking it as they feed; one never does', { timeout: 20000 }, () => {
    const outs: number[] = [];
    for (let k = 0; k < 10; k++) {
      const r = feed(k, 3, 40);
      outs.push(r.out);
      for (let i = 1; i < r.shrunk.length; i++) expect(r.shrunk[i]!).toBeGreaterThanOrEqual(r.shrunk[i - 1]!);
    }
    // About ten turns (a blow that drops the torch to the floor, where less can be taken, makes it longer).
    outs.sort((a, b) => a - b);
    expect(outs[5]!).toBeGreaterThanOrEqual(8);
    expect(outs[5]!).toBeLessThanOrEqual(12);
    for (const o of outs) expect(o).toBeGreaterThan(0);
    const one = feed(0, 1, 120);
    expect(one.out).toBe(-1);
    expect(Math.max(...one.shrunk)).toBeGreaterThan(15);
    expect(Math.max(...one.shrunk)).toBeLessThan(75);
  });

  it('the battering lands on the arm that holds the flame, grazes mostly', { timeout: 20000 }, () => {
    const struck: Extract<Event, { kind: 'struck' }>[] = [];
    for (let k = 0; k < 80; k++) for (const e of feed(k, 3, 30).blows) if (e.kind === 'struck') struck.push(e);
    expect(struck.length).toBeGreaterThan(30);
    const arm = struck.filter((e) => e.place === 'leftArm').length;
    const graze = struck.filter((e) => e.grade === GRADE.graze).length;
    expect(arm / struck.length).toBeGreaterThan(0.5);
    expect(graze / struck.length).toBeGreaterThan(0.85);
  });

  it('a fed moth glows: a weak source in the field, fading', () => {
    const { s, h, torch } = scene('fight');
    put(h, GALLERY);
    const m = addCreature(s, 'moth', GALLERY.x, GALLERY.y);
    rec(s, m).awake = true;
    for (let k = 0; k < 6; k++) step(s);
    const glow = rec(s, m).glow;
    expect(glow).toBeGreaterThan(0);
    expect(creatureLights(s)).toEqual([{ x: m.x, y: m.y, power: Math.floor((glow * MOTH.light.power) / 100), radius: MOTH.light.radius }]);
    // Full, in the dark: the field holds its glow where it is, and it fades a turn at a time.
    out(s, torch, 'hand');
    rec(s, m).glow = 100;
    const lit = fieldOf(s).total[idx(s, m)]!;
    expect(lit).toBeGreaterThanOrEqual(SEE);
    rec(s, m).home = { x: m.x, y: m.y };
    step(s);
    expect(rec(s, m).glow).toBe(100 - MOTH.fade);
    for (let k = 0; k < 60; k++) step(s);
    expect(rec(s, m).glow).toBe(0);
    expect(creatureLights(s)).toEqual([]);
  });
});

describe('seen and told', () => {
  /** The hireling alone walks the torch along the party's way, a step a turn, then stands: the events, and what each turn saw. */
  function walk(seed: string, turns: number): { s: GameState; log: { turn: number; events: Event[]; saw: number[] }[] } {
    const s = newGame({ seed });
    for (const m of s.party.members) s.bodies[m.body]!.dead = true;
    const h = s.bodies[0]!;
    h.blood = 100000;
    const l = s.level;
    const route = wayTo(s, h.x, h.y, idx(s, l.crystalFront))!;
    const log: { turn: number; events: Event[]; saw: number[] }[] = [];
    let k = 0;
    while (s.turn < turns && !s.end) {
      const next = route[k];
      if (next !== undefined && h.rest === 0 && !h.down && canStep(s, h.x, h.y, (next % l.w) - h.x, Math.floor(next / l.w) - h.y)) {
        walkStep(s, h, (next % l.w) - h.x, Math.floor(next / l.w) - h.y, 0);
        k++;
      }
      step(s);
      const f = fieldOf(s);
      log.push({ turn: s.turn, events: s.events, saw: seenCreatures(s, f, 0).map((b) => b.id) });
    }
    return { s, log };
  }

  it('each creature is sighted once, when the hireling first sees it lit and in sight; frightened by it, once', { timeout: 30000 }, () => {
    let sighted = 0;
    for (const seed of ['seen-0', 'seen-1', 'seen-2', 'seen-3', 'seen-4']) {
      const { s, log } = walk(seed, 120);
      const told = log.flatMap((t) => t.events).filter((e) => e.kind === 'sighted');
      const ids = told.map((e) => e.body);
      expect(new Set(ids).size, seed).toBe(ids.length);
      sighted += ids.length;
      for (const c of s.creatures) expect(ids.includes(c.body)).toBe(c.seenBy.includes(0));
      for (const e of told) expect(TEXT[e.why], e.why).toBeDefined();
    }
    expect(sighted).toBeGreaterThan(5);
  });

  it('a creature first seen is told only when lit and in sight, never through rock', () => {
    const { s, h } = scene('rock');
    const r = roosts(s.level)[0]!.at;
    const m = addCreature(s, 'moth', r.x, r.y);
    rec(s, m).glow = 100;
    rec(s, m).awake = true;
    // Lit by its own glow, behind rock from the hireling, the torch put away.
    const torch = inHand(s, 0, 0)!;
    torch.lit = false;
    const g = lightGrid(s.level);
    rec(s, m).home = r;
    const hidden = s.level.kind.findIndex((_, i) => walkable(s.level, i) && Math.abs((i % s.level.w) - r.x) + Math.abs(Math.floor(i / s.level.w) - r.y) < 8 && !canSee(g, r.x, r.y, i % s.level.w, Math.floor(i / s.level.w)));
    put(h, at(s, hidden));
    step(s);
    expect(s.events.filter((e) => e.kind === 'sighted')).toEqual([]);
    expect(rec(s, m).seenBy).toEqual([]);
    const fear = h.fear;
    const inSight = s.level.kind.findIndex((_, i) => walkable(s.level, i) && Math.abs((i % s.level.w) - m.x) + Math.abs(Math.floor(i / s.level.w) - m.y) < 4 && canSee(g, m.x, m.y, i % s.level.w, Math.floor(i / s.level.w)));
    put(h, at(s, inSight));
    step(s);
    expect(s.events.filter((e) => e.kind === 'sighted').map((e) => e.body)).toEqual([m.id]);
    expect(h.fear).toBeGreaterThanOrEqual(fear + FIRST_SIGHT.moth - 4 - 1);
    step(s);
    expect(s.events.filter((e) => e.kind === 'sighted')).toEqual([]);
  });

  it('tapping is told only of a tapper near and unseen, now and then', () => {
    const { s, h, torch, t, out } = tapperScene('tap');
    torch.lit = false;
    put(h, out(9));
    const told: number[] = [];
    for (let k = 0; k < 60; k++) {
      step(s);
      const f = fieldOf(s);
      for (const e of s.events) {
        if (e.kind !== 'tapping') continue;
        told.push(s.turn);
        expect(TEXT[e.why]).toBeDefined();
        expect(seenCreatures(s, f, 0).some((b) => b.id === t.id)).toBe(false);
        const heard = distances(s.level, [t], open(s))[idx(s, h)]!;
        expect(heard).toBeLessThanOrEqual(TAPPER.tapping.near + 2);
      }
      if (h.dead || h.down) break;
    }
    for (let i = 1; i < told.length; i++) expect(told[i]! - told[i - 1]!).toBeGreaterThanOrEqual(TAPPER.tapping.every);
    // Out of hearing, nothing.
    const far = newGame({ seed: 'tap', creatures: false });
    const end = deadEnds(far)[0]!.at;
    addCreature(far, 'tapper', end.x, end.y);
    for (let k = 0; k < 40; k++) {
      step(far);
      expect(far.events.filter((e) => e.kind === 'tapping')).toEqual([]);
    }
  });
});

describe('determinism', () => {
  it('a run with creatures replays to the same hash, and differs from one without', { timeout: 20000 }, () => {
    const record: Recorded[] = [{ at: 0, cmd: { c: 'followParty' } as Command }];
    const a = replay({ seed: 'replay-creatures' }, record, 250);
    const b = replay({ seed: 'replay-creatures' }, record, 250);
    expect(a.creatures.length).toBeGreaterThan(1);
    expect(hashState(a)).toBe(hashState(b));
    expect(JSON.parse(JSON.stringify(a))).toEqual(JSON.parse(JSON.stringify(b)));
    expect(hashState(replay({ seed: 'replay-creatures', creatures: false }, record, 250))).not.toBe(hashState(a));
  });
});
