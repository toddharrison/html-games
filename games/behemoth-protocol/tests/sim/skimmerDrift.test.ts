import { fnv1a } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { driveFacts } from '../../src/input/bot/drive';
import { hullBox, hullWidth, IDLE_COMMAND, lateralLimit, speedLimits, type PlayerCommand } from '../../src/sim/behemoth';
import { orientedBox } from '../../src/sim/math';
import { practiceDrift } from '../../src/sim/practice';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The Skimmer drifts (SPEC §5.5, §15 "The Skimmer drifts (Dec 28)"): its steering turns its nose, and its
 * course follows `ChassisDef.drift` seconds behind, so it slides wide through a turn and settles. At 0, and
 * on every other hull (none in its data), it drives exactly as before.
 */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 60;
const DEG = 180 / Math.PI;

/** A Skimmer (or `chassis`) on open ground with nothing to fight, its drift `drift` (undefined: the field taken off its data). */
function open(drift: number | undefined, chassis: ChassisId = 'skimmer'): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(1, chassis).behemoth });
  w.encounter.off = true;
  const { drift: _, ...rest } = w.behemoth.chassis;
  w.behemoth.chassis = drift === undefined ? rest : { ...rest, drift };
  w.terrain.ensure(0, 6000);
  for (let c = 0; c < 6000 / TS; c++) for (let r = 0; r < ROWS; r++) Object.assign(w.terrain.tile(c, r)!, { mat: 'ground', state: 'intact', hp: 1 });
  return w;
}

function step(w: World, cmd: Partial<PlayerCommand> = {}) {
  stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
  w.events.length = 0;
}

/** The course's angle off straight ahead (radians). */
const course = (w: World) => Math.atan2(w.behemoth.vy, w.behemoth.vx);

describe('the Skimmer drifts (SPEC §5.5)', () => {
  it('is the only hull with a drift in its data: half a second', () => {
    expect(CHASSIS.skimmer.drift).toBe(0.5);
    for (const c of Object.values(CHASSIS)) if (c.id !== 'skimmer') expect(c.drift, c.id).toBeUndefined();
  });

  for (const [speed, throttle] of [['cruise', 0], ['top', 1]] as const) {
    it(`at ${speed}, a full steer held and let go: the heading leads the course into the turn, the course comes round after it, and both settle straight, never past the most it may turn, never slowing, and its box where it is and as it points`, () => {
      const run = (drift: number) => {
        const w = open(drift);
        const b = w.behemoth;
        for (let i = 0; i < 360; i++) step(w, { throttle });
        const y0 = b.y;
        const lim = speedLimits(b);
        const most = Math.atan(b.chassis.lateral.maxRatio);
        let leadIn = 0;
        let leadOut = 0;
        let lastX = b.x;
        const check = () => {
          expect(Math.abs(b.heading)).toBeLessThanOrEqual(most + 1e-12);
          expect(Math.abs(b.vy)).toBeLessThanOrEqual(lateralLimit(b) + 1e-9);
          // Never a stop or a reverse: on at its speed, and on up the field every step.
          expect(b.vx).toBeGreaterThanOrEqual(lim.min - 1e-9);
          expect(b.x).toBeGreaterThan(lastX);
          lastX = b.x;
          // What it hits is where it is, turned as it points.
          expect(hullBox(b)).toEqual(orientedBox(b.x, b.y, b.chassis.length / 2, hullWidth(b) / 2, b.heading));
        };
        for (let i = 0; i < 180; i++) {
          step(w, { throttle, steer: 1 });
          check();
          leadIn = Math.max(leadIn, (b.heading - course(w)) * DEG);
        }
        const yLetGo = b.y - y0;
        let settled = -1;
        for (let i = 0; i < 600; i++) {
          step(w, { throttle });
          check();
          leadOut = Math.max(leadOut, (course(w) - b.heading) * DEG);
          // The course never swings back past straight once let go: no fishtail.
          expect(b.vy).toBeGreaterThanOrEqual(-1e-9);
          if (settled < 0 && Math.abs(b.vy) < 0.5 && Math.abs(b.heading) < 0.5 / DEG) settled = i / 60;
        }
        return { leadIn, leadOut, yLetGo, on: b.y - y0 - yLetGo, settled, heading: b.heading, vy: b.vy };
      };
      const none = run(0);
      const sk = run(0.5);
      // Without drift the heading is the course.
      expect(none.leadIn).toBeLessThan(1e-9);
      expect(none.leadOut).toBeLessThan(1e-9);
      // With it: the nose ahead into the turn, and straight ahead of the course after letting go, by some degrees.
      expect(sk.leadIn).toBeGreaterThan(speed === 'cruise' ? 8 : 5);
      expect(sk.leadOut).toBeGreaterThan(speed === 'cruise' ? 10 : 6);
      // It slides wide: less far across as it lets go, and further on after, by most of a hull's half-width.
      expect(sk.yLetGo).toBeLessThan(none.yLetGo - 15);
      expect(sk.on).toBeGreaterThan(none.on + 15);
      // Settled straight, later but within two seconds of the hull without.
      expect(Math.abs(sk.heading)).toBeLessThan(1e-6);
      expect(Math.abs(sk.vy)).toBeLessThan(1e-3);
      expect(sk.settled).toBeGreaterThan(none.settled);
      expect(sk.settled).toBeLessThan(none.settled + 2);
    });
  }

  it('on a straight with no steer, holds its lane exactly as it does without drift', () => {
    for (const throttle of [-1, 0, 1] as const) {
      const [a, b] = [open(0), open(0.5)];
      for (let i = 0; i < 1200; i++) {
        step(a, { throttle });
        step(b, { throttle });
        expect(b.behemoth.y).toBe(a.behemoth.y);
        expect(b.behemoth.heading).toBe(0);
        expect(b.behemoth.x).toBe(a.behemoth.x);
      }
    }
  });

  it('steered into the field edge, arrives square as without drift: no snap at the edge', () => {
    for (const drift of [0, 0.5]) {
      const w = open(drift);
      const b = w.behemoth;
      for (let i = 0; i < 120; i++) step(w);
      const half = hullWidth(b) / 2;
      let snap = 0;
      for (let i = 0; i < 1200; i++) {
        const vy = b.vy;
        step(w, { steer: -1 });
        if (b.y === half) snap = Math.max(snap, Math.abs(vy));
      }
      expect(b.y, `drift ${drift}`).toBeLessThan(half + 2);
      expect(snap, `drift ${drift}`).toBeLessThan(2);
    }
  });

  it('the autopilot knows where its slide ends: where it would come to rest letting go now is where it does', () => {
    const w = open(0.5);
    const b = w.behemoth;
    for (let i = 0; i < 120; i++) step(w);
    for (let i = 0; i < 90; i++) step(w, { steer: 1 });
    const { drift } = driveFacts(w, 'standard').rest;
    const y0 = b.y;
    for (let i = 0; i < 600; i++) step(w);
    expect(drift).toBeGreaterThan(10);
    expect(b.y - y0).toBeCloseTo(drift, 0);
  });

  it('`?drift` sets a practice battle’s Skimmer’s drift and leaves the content table, any other hull, and no param as they are', () => {
    const sk = open(0.5).behemoth;
    sk.chassis = CHASSIS.skimmer;
    practiceDrift(sk, undefined);
    expect(sk.chassis).toBe(CHASSIS.skimmer);
    practiceDrift(sk, 1.2);
    expect(sk.chassis.drift).toBe(1.2);
    expect(CHASSIS.skimmer.drift).toBe(0.5);
    practiceDrift(sk, 0);
    expect(sk.chassis.drift).toBe(0);
    const c2 = open(undefined, 'class2').behemoth;
    const before = c2.chassis;
    practiceDrift(c2, 1);
    expect(c2.chassis).toBe(before);
    expect(c2.chassis.drift).toBeUndefined();
  });
});

/** Each step's hash of what moves in a battle: the hull's motion and everything on the field, exact (JSON writes a number's every bit). */
function battleHashes(seed: number, drift: number | undefined, steps: number, bot: boolean): string[] {
  const w = createWorld({ seed, frameWidth: 324, fieldRows: 36, behemoth: newRun(seed, 'skimmer').behemoth });
  const { drift: _, ...rest } = w.behemoth.chassis;
  w.behemoth.chassis = drift === undefined ? rest : { ...rest, drift };
  const b = w.behemoth;
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    // The autopilot, or a steering that changes every 40 steps by the seed.
    const k = Math.floor(i / 40);
    const cmd = bot ? demoCommand(w) : { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y, steer: (((seed * 7 + k * 13) % 3) - 1) as -1 | 0 | 1, throttle: (((seed + k * 5) % 3) - 1) as -1 | 0 | 1 };
    stepWorld(w, cmd);
    w.events.length = 0;
    const units = w.enemies.map((e) => [e.id, e.x, e.y, e.hp, e.alive]);
    out.push(fnv1a(JSON.stringify([w.time, b.x, b.y, b.vx, b.vy, b.ay, b.heading, 'nose' in b, b.armor, b.treads.hp, units, w.projectiles.length])));
  }
  return out;
}

describe('at 0 the Skimmer drives exactly as with no drift in its data', () => {
  it('step for step over seeded battles, steered by hand and by the autopilot, the hull with no nose of its own', { timeout: 120_000 }, () => {
    for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
      for (const bot of [false, true]) {
        const missing = battleHashes(seed, undefined, 900, bot);
        const zero = battleHashes(seed, 0, 900, bot);
        expect(zero, `seed ${seed}${bot ? ', the autopilot' : ''}`).toEqual(missing);
        // And with the drift it does move.
        if (seed === 1) expect(battleHashes(seed, 0.5, 900, bot)).not.toEqual(missing);
      }
    }
  });
});
