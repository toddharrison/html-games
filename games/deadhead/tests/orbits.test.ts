// The sky in motion (SPEC 5.11.1): bodies go round their star, and the hours between ports follow.

import { describe, expect, it } from 'vitest';
import { MOTION } from '../src/content/sky.ts';
import { DAY } from '../src/content/tuning.ts';
import { dist } from '../src/sim/math.ts';
import { newGame } from '../src/sim/newGame.ts';
import { angleOf, bodyAt, cos10, nearest, orbitDay, placeAt, portDistances, sin10, TURN, yearOf } from '../src/sim/orbits.ts';
import { hashValue } from '../src/sim/hash.ts';
import type { GameState } from '../src/sim/state.ts';

let made: string | null = null;
const game = (): GameState => {
  made ??= JSON.stringify(newGame('bot-1'));
  return JSON.parse(made) as GameState;
};

describe('whole-number trigonometry (SPEC 17.3)', () => {
  it('sine and cosine from the table', () => {
    expect([sin10(0), sin10(900), sin10(1800), sin10(2700), sin10(TURN)]).toEqual([0, 10000, 0, -10000, 0]);
    expect([cos10(0), cos10(900), cos10(1800)]).toEqual([10000, 0, -10000]);
    expect(sin10(300)).toBe(5000);
    expect(sin10(-300)).toBe(-5000);
    expect(sin10(455)).toBeGreaterThan(sin10(450));
    for (let a = 0; a < TURN; a += 37) expect(Math.abs(sin10(a) * sin10(a) + cos10(a) * cos10(a) - 100_000_000)).toBeLessThan(400_000);
  });

  it('the angle of a point', () => {
    expect(angleOf(100, 0)).toBe(0);
    expect(angleOf(0, 100)).toBe(900);
    expect(angleOf(-100, 0)).toBe(1800);
    expect(angleOf(0, -100)).toBe(2700);
    expect(angleOf(100, 100)).toBe(450);
  });

  it('a year by the distance: the far worlds are the slow ones', () => {
    expect(yearOf(0, false)).toBe(0);
    expect(yearOf(150, false)).toBeGreaterThanOrEqual(MOTION.least);
    expect(yearOf(1100, false)).toBeGreaterThan(yearOf(400, false));
    expect(yearOf(400, false)).toBeGreaterThan(yearOf(150, false));
    // The square of the year as the cube of the distance: four times as far, eight times as long.
    const near = yearOf(250, false);
    const far = yearOf(1000, false);
    expect(Math.abs(far - near * 8)).toBeLessThan(near);
  });
});

describe('orbits (SPEC 5.11.1)', () => {
  it('a new run opens with everything where the sector put it', () => {
    const s = game();
    expect(s.orbits.bodies.length).toBe(s.sector.bodies.length);
    for (const b of s.sector.bodies) expect(bodyAt(s, b.id, 0)).toEqual({ x: b.x, y: b.y });
    for (const p of s.sector.places) expect(placeAt(s, p.id, 0)).toEqual({ x: p.x, y: p.y });
    expect(portDistances(s.sector)).toEqual([...s.sector.distances].sort((a, b) => a.a - b.a || a.b - b.b));
  });

  it('a body keeps its distance and comes round in its year; a place on it goes with it; a beacon holds still', () => {
    const s = game();
    const sec = s.sector;
    const b = sec.bodies.find((x) => x.parent < 0 && s.orbits.bodies[x.id]!.period > 0 && sec.places.some((p) => p.body === x.id))!;
    const o = s.orbits.bodies[b.id]!;
    const p = sec.places.find((x) => x.body === b.id)!;
    const off = { dx: p.x - b.x, dy: p.y - b.y };
    const beacons = JSON.stringify(sec.systems.map((y) => y.beacons));
    const start = { x: b.x, y: b.y };
    s.time = Math.floor(o.period / 2) * DAY;
    orbitDay(s);
    expect(Math.abs(dist(0, 0, b.x, b.y) - o.r)).toBeLessThanOrEqual(3);
    // Half a year on she is on the far side of her star.
    expect(dist(b.x, b.y, start.x, start.y)).toBeGreaterThan(o.r);
    expect({ dx: p.x - b.x, dy: p.y - b.y }).toEqual(off);
    s.time = o.period * DAY;
    orbitDay(s);
    expect({ x: b.x, y: b.y }).toEqual(start);
    expect(JSON.stringify(sec.systems.map((y) => y.beacons))).toBe(beacons);
  });

  it('a moon goes round its world', () => {
    const s = game();
    const m = s.sector.bodies.find((x) => x.parent >= 0);
    if (!m) return;
    const w = s.sector.bodies[m.parent]!;
    const far = dist(m.x, m.y, w.x, w.y);
    s.time = 40 * DAY;
    orbitDay(s);
    expect(Math.abs(dist(m.x, m.y, w.x, w.y) - far)).toBeLessThanOrEqual(3);
  });

  it('the hours between two ports change with the days, the same every time', () => {
    const a = game();
    const b = game();
    const before = hashValue(a.sector.distances);
    for (const s of [a, b]) {
      for (let d = 1; d <= 120; d++) {
        s.time += DAY;
        orbitDay(s);
      }
    }
    expect(hashValue(a.sector.distances)).not.toBe(before);
    expect(hashValue(a.sector.distances)).toBe(hashValue(b.sector.distances));
    expect(hashValue(a.sector.bodies)).toBe(hashValue(b.sector.bodies));
  });

  it('says when two ports of a system are next nearest', () => {
    const s = game();
    const sec = s.sector;
    let found = false;
    for (const d of sec.distances) {
      const n = nearest(s, d.a, d.b);
      if (!n) continue;
      found = true;
      expect(n.hours).toBeLessThan(n.now);
      expect(n.days % MOTION.every).toBe(0);
      // On that day they are that near.
      const t = game();
      t.time = n.days * DAY;
      orbitDay(t);
      const then = portDistances(t.sector).find((x) => x.a === Math.min(d.a, d.b) && x.b === Math.max(d.a, d.b))!;
      expect(then.hours).toBe(n.hours);
    }
    expect(found).toBe(true);
    const far = sec.places.find((p) => p.system !== sec.places[sec.distances[0]!.a]!.system)!;
    expect(nearest(s, sec.distances[0]!.a, far.id)).toBeNull();
  });
});
