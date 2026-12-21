import { describe, expect, it, vi } from 'vitest';
import { LIGHT } from '../../src/content/tuning';
import { levelsOf, place, within, type Affine, type HeightField } from '../../src/render/light/heights';
import { BattleLights, beamLines, DAY_TIMES, headlights, lampLights, onArc, sunOf, testLights, timeOfDay } from '../../src/render/light/lights';
import { ADDED_DEPTH, LIGHT_DEPTH, litDepth, overLight } from '../../src/render/light/order';
import { litOverlays, makeLitSet } from '../../src/render/lit';
import { HEIGHTS } from '../../src/render/lit/heights';
import { VEIL_DEPTH } from '../../src/render/weatherView';
import { ENEMIES } from '../../src/content/enemies';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import type { LaserLane } from '../../src/sim/entities';
import { createWorld, stepWorld } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';

/** The light pilot's pure side (render/light/; SPEC §11.5): the picture of heights, the battle's lights, the time of day, and the drawing order. */

// The weather view (for the veil's depth) is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const FLAT: Affine = [1, 0, 0, 1, 0, 0];
const field = (w: number, h: number): HeightField => ({ w, h, data: new Uint32Array(w * h) });
const pic = (w: number, h: number, levels: number[], unders?: number[]) => ({ w, h, levels: Uint8Array.from(levels), ...(unders ? { unders: Uint8Array.from(unders) } : {}) });
/** A pixel of the field as the light reads it: the top of the highest thing, its underside, and the top of what stands under it. */
const stack = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff];
/** The field's rows as lists, for reading a failure. */
const rows = (f: HeightField) => Array.from({ length: f.h }, (_, y) => Array.from(f.data.subarray(y * f.w, (y + 1) * f.w)));
/** Where the field holds anything: [x, y, level]. */
const standing = (f: HeightField) => Array.from(f.data).flatMap((v, i) => (v ? [[i % f.w, Math.floor(i / f.w), v]] : []));

describe('the picture of heights', () => {
  it('heights become levels of the top: the ground 0, anything standing at least 1, the top 255', () => {
    expect(Array.from(levelsOf([0, 0.01, 14, 28, 40], 28))).toEqual([0, 1, 128, 255, 255]);
  });

  it('a picture lands where it is placed, and the field is flat where there is none', () => {
    const f = field(6, 5);
    place(f, pic(2, 2, [1, 2, 3, 4]), within(FLAT, 3, 2, 0, 1, 1));
    expect(rows(f)).toEqual([
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 1, 2, 0],
      [0, 0, 0, 3, 4, 0],
      [0, 0, 0, 0, 0, 0],
    ]);
  });

  it('a turned picture lands on the pixels its colours are drawn on', () => {
    // A row of three, turned a quarter (x to down the screen) about (5, 5): it runs down the column left of 5.
    const f = field(10, 10);
    place(f, pic(3, 1, [10, 20, 30]), within(FLAT, 5, 5, Math.PI / 2, 1, 1));
    expect(standing(f)).toEqual([
      [4, 5, 10],
      [4, 6, 20],
      [4, 7, 30],
    ]);
  });

  it('a picture drawn about its origin inside a turned, moved parent lands as Phaser draws it', () => {
    // A part 2 wide, its origin at its middle, 3 ahead in a container at (10, 20) turned a quarter: its middle is at (10, 23).
    const f = field(20, 30);
    const container = within(FLAT, 10, 20, Math.PI / 2, 1, 1);
    const part = within(container, 3, 0, 0, 1, 1);
    place(f, pic(2, 2, [1, 2, 3, 4]), within(part, -1, -1, 0, 1, 1));
    // The picture's x runs down the screen, its y to the left.
    expect(standing(f)).toEqual([
      [9, 22, 3],
      [10, 22, 1],
      [9, 23, 4],
      [10, 23, 2],
    ]);
  });

  it('a mirrored picture is mirrored, and a scaled one covers the pixels it is drawn over', () => {
    const f = field(8, 3);
    place(f, pic(3, 1, [10, 20, 30]), within(FLAT, 5, 1, 0, -1, 1));
    expect(rows(f)[1]).toEqual([0, 0, 30, 20, 10, 0, 0, 0]);
    const g = field(6, 4);
    place(g, pic(2, 1, [7, 9]), within(FLAT, 1, 1, 0, 2, 2));
    expect(rows(g)).toEqual([
      [0, 0, 0, 0, 0, 0],
      [0, 7, 7, 9, 9, 0],
      [0, 7, 7, 9, 9, 0],
      [0, 0, 0, 0, 0, 0],
    ]);
  });

  it('the taller wins, whichever is placed first, and a picture with nothing somewhere leaves what is there', () => {
    const f = field(3, 1);
    place(f, pic(3, 1, [50, 50, 50]), FLAT);
    place(f, pic(3, 1, [20, 90, 0]), FLAT);
    expect(rows(f)[0]).toEqual([50, 90, 50]);
    const g = field(3, 1);
    place(g, pic(3, 1, [20, 90, 0]), FLAT);
    place(g, pic(3, 1, [50, 50, 50]), FLAT);
    expect(rows(g)[0]).toEqual([50, 90, 50]);
  });

  it('a thing with open air under it keeps its underside, and what stands beneath it, whichever is placed first', () => {
    // A head (top 200, underside 150) over: the ground, a tank (60), one of its own legs (150), and something that pokes up into it (170).
    const head = pic(4, 1, [200, 200, 200, 200], [150, 150, 150, 150]);
    const under = pic(4, 1, [0, 60, 150, 170]);
    const want = [
      [200, 150, 0],
      [200, 150, 60],
      // A leg reaches the head's underside: no air between them (the underside is not over what is beneath), so solid to the top.
      [200, 150, 150],
      // What pokes up into the head: solid.
      [200, 0, 0],
    ];
    const f = field(4, 1);
    place(f, under, FLAT);
    place(f, head, FLAT);
    expect(Array.from(f.data, stack)).toEqual(want);
    const g = field(4, 1);
    place(g, head, FLAT);
    place(g, under, FLAT);
    expect(Array.from(g.data, stack)).toEqual(want);
  });

  it('something taller than a thing on legs stands over it, solid', () => {
    const f = field(1, 1);
    place(f, pic(1, 1, [200], [150]), FLAT);
    place(f, pic(1, 1, [240]), FLAT);
    expect(stack(f.data[0]!)).toEqual([240, 0, 0]);
  });

  it('a wear overlay reads the top alone of what it lies on, and leaves what is beneath that', () => {
    const f = field(2, 1);
    // A head over a low thing, and a plate standing in the open air under a head.
    place(f, pic(2, 1, [200, 200], [150, 150]), FLAT);
    place(f, pic(2, 1, [60, 0]), FLAT);
    // Far under the head's top: not the overlay's own part, so the overlay gives way.
    place(f, pic(2, 1, [40, 40]), FLAT, 8);
    expect(Array.from(f.data, stack)).toEqual([
      [200, 150, 60],
      [200, 150, 0],
    ]);
    // On its own part, a dent takes the top down and nothing else.
    const g = field(1, 1);
    place(g, pic(1, 1, [44], [20]), FLAT);
    place(g, pic(1, 1, [40]), FLAT, 8);
    expect(stack(g.data[0]!)).toEqual([40, 20, 0]);
  });

  it('a picture off the field, or half off it, is cut at the edge', () => {
    const f = field(4, 4);
    place(f, pic(3, 3, Array(9).fill(5)), within(FLAT, -2, 2, 0, 1, 1));
    place(f, pic(3, 3, Array(9).fill(5)), within(FLAT, 40, -40, 0.3, 1, 1));
    expect(rows(f)).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [5, 0, 0, 0],
      [5, 0, 0, 0],
    ]);
  });

  it('a wear overlay keeps its own height over its plate, dents and all, and gives way to something taller', () => {
    // A plate at 40 with a turret at 120 on it; the wear sheet over them is 40 with a dent to 33.
    const f = field(4, 1);
    place(f, pic(4, 1, [40, 40, 120, 40]), FLAT);
    place(f, pic(4, 1, [40, 33, 33, 0]), FLAT, 8);
    expect(rows(f)[0]).toEqual([40, 33, 120, 40]);
    // Without the overlay's rule the dent would be lost under the plate.
    const g = field(4, 1);
    place(g, pic(4, 1, [40, 40, 120, 40]), FLAT);
    place(g, pic(4, 1, [40, 33, 33, 0]), FLAT);
    expect(rows(g)[0]).toEqual([40, 40, 120, 40]);
  });

  it("the hull's wear sheets are named as overlays, by keys the lit set has", () => {
    const set = makeLitSet();
    expect(litOverlays().size).toBeGreaterThan(0);
    for (const key of litOverlays()) expect(set.has(key), key).toBe(true);
  });

  it('the top clears the tallest thing in the lit set with little to spare, and a light tank and a soldier are many levels', () => {
    let tallest = 0;
    for (const frames of makeLitSet().values()) for (const p of frames.values()) for (const h of p.height) tallest = Math.max(tallest, h);
    expect(LIGHT.top).toBeGreaterThanOrEqual(tallest);
    expect(LIGHT.top).toBeLessThanOrEqual(tallest * 1.15);
    const [tank, soldier] = levelsOf([HEIGHTS.lightTank.hull, HEIGHTS.infantry.shoulders], LIGHT.top);
    expect(tank).toBeGreaterThanOrEqual(36);
    expect(soldier).toBeGreaterThanOrEqual(30);
  });
});

describe('the time of day', () => {
  it('is the same every time for a seed, and one of the three by day', () => {
    for (let seed = 0; seed < 200; seed++) {
      const time = timeOfDay(seed);
      expect(DAY_TIMES).toContain(time);
      expect(timeOfDay(seed)).toBe(time);
    }
  });

  it('comes to all three over a spread of seeds, none of them rare', () => {
    const count = { morning: 0, noon: 0, afternoon: 0 };
    for (let seed = 1; seed <= 600; seed++) count[timeOfDay(seed * 7919)]++;
    for (const n of Object.values(count)) expect(n).toBeGreaterThan(120);
  });

  it(
    "takes nothing from the sim's streams: a battle stepped with the roll made every step is the battle stepped without it",
    () => {
      for (const seed of [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233]) {
        const opts = { seed, frameWidth: 324, fieldRows: 36 };
        const plain = createWorld(opts);
        const rolled = createWorld(opts);
        timeOfDay(rolled.seed);
        for (let i = 0; i < 240; i++) {
          stepWorld(plain, { ...IDLE_COMMAND });
          timeOfDay(rolled.seed);
          stepWorld(rolled, { ...IDLE_COMMAND });
        }
        expect(rolled.tick).toBe(240);
        expect(rolled, `seed ${seed}`).toEqual(plain);
      }
    },
    30_000,
  );

  const DEG = Math.PI / 180;
  /** A sun's direction: toward the right of the screen, up it (ahead), and up off the ground. */
  const toward = (time: keyof typeof LIGHT.sun) => {
    const { bearing, elevation } = sunOf(time);
    return [Math.sin(bearing) * Math.cos(elevation), Math.cos(bearing) * Math.cos(elevation), Math.sin(elevation)] as const;
  };

  it('the sun at noon stands due ahead, well short of overhead: a shadow straight down the screen about as long as the thing is tall', () => {
    const [right, ahead, up] = toward('noon');
    expect(right).toBeCloseTo(0, 9);
    expect(ahead).toBeGreaterThan(0);
    expect(sunOf('noon').elevation / DEG).toBeGreaterThanOrEqual(45);
    expect(sunOf('noon').elevation / DEG).toBeLessThanOrEqual(50);
    expect(sunOf('noon').elevation / DEG).toBeCloseTo(LIGHT.arc.noon, 9);
    // A shadow's length for a thing 1 tall.
    expect(ahead / up).toBeGreaterThan(0.8);
    expect(ahead / up).toBeLessThan(1.05);
  });

  it('it rises on the right and sets on the left: low from the upper right in the morning, low from the upper left in the afternoon', () => {
    expect(onArc(-90).bearing).toBeCloseTo(90, 9);
    expect(onArc(-90).height).toBeCloseTo(0, 9);
    expect(onArc(90).bearing).toBeCloseTo(270, 9);
    expect(onArc(90).height).toBeCloseTo(0, 9);
    const [morning, afternoon] = [toward('morning'), toward('afternoon')];
    expect(morning[0]).toBeGreaterThan(0.5);
    expect(afternoon[0]).toBeLessThan(-0.5);
    for (const time of ['morning', 'afternoon'] as const) {
      expect(toward(time)[1], time).toBeGreaterThan(0);
      expect(sunOf(time).elevation / DEG, time).toBeGreaterThanOrEqual(20);
      expect(sunOf(time).elevation / DEG, time).toBeLessThanOrEqual(25);
    }
    // The afternoon is the morning mirrored: as far past noon as the morning is before it.
    expect(afternoon[0]).toBeCloseTo(-morning[0], 9);
    expect(afternoon.slice(1)).toEqual(morning.slice(1).map((v) => expect.closeTo(v, 9)));
  });

  it('morning, noon, afternoon, and the moon are four places on one arc, in that order across the sky', () => {
    // The arc is a great circle: every place on it is square to the one line through the sky that the arc turns about.
    const top = LIGHT.arc.noon * DEG;
    const axis = [0, -Math.sin(top), Math.cos(top)] as const;
    for (const time of Object.keys(LIGHT.sun) as (keyof typeof LIGHT.sun)[]) {
      const at = toward(time);
      expect(at[0] * axis[0] + at[1] * axis[1] + at[2] * axis[2], time).toBeCloseTo(0, 9);
    }
    expect(LIGHT.sun.morning.along).toBeLessThan(LIGHT.sun.noon.along);
    expect(LIGHT.sun.noon.along).toBeLessThan(LIGHT.sun.afternoon.along);
    expect(Math.abs(LIGHT.sun.night.along)).toBeLessThan(90);
  });

  it("the arc's numbers are read each time: changed, the sun stands somewhere else at once", () => {
    const arc = LIGHT.arc as { noon: number };
    const morning = LIGHT.sun.morning as { along: number };
    const [noon, along] = [arc.noon, morning.along];
    try {
      arc.noon = 30;
      expect(sunOf('noon').elevation / DEG).toBeCloseTo(30, 9);
      morning.along = -90;
      expect(sunOf('morning').elevation).toBeCloseTo(0, 9);
    } finally {
      arc.noon = noon;
      morning.along = along;
    }
    expect(sunOf('noon').elevation / DEG).toBeCloseTo(noon, 9);
  });

  it('every sun and the moon stand up the screen, so shadows fall back over ground the battle has already made', () => {
    // Terrain is generated ahead of the view and little behind it: a sun down the screen would have its casters missing.
    for (const time of Object.keys(LIGHT.sun) as (keyof typeof LIGHT.sun)[]) {
      const sun = sunOf(time);
      expect(Math.cos(sun.bearing), time).toBeGreaterThan(0.2);
      expect(sun.elevation).toBeGreaterThan(0);
      expect(sun.elevation).toBeLessThan(Math.PI / 2);
    }
  });
});

describe("the battle's lights", () => {
  it('an explosion is a light where it went off, reaching by its size, for as long as its fireball and a fade after', () => {
    const lights = new BattleLights();
    lights.blast(100, 30, 20, 0.24);
    const [l] = lights.lights();
    expect(lights.lights()).toHaveLength(1);
    expect(l).toMatchObject({ x: viewX(100, 30), y: viewY(100), z: LIGHT.blast.z, strength: LIGHT.blast.strength, add: LIGHT.blast.add, reach: 20 * LIGHT.blast.reach, shadows: true });
    expect(l!.color).toEqual(LIGHT.blast.color);
    lights.step(0.2);
    expect(lights.lights()[0]!.strength).toBe(LIGHT.blast.strength);
    // Half way through the fade.
    lights.step(0.04 + LIGHT.blast.after / 2);
    expect(lights.lights()[0]!.strength).toBeCloseTo(LIGHT.blast.strength / 2, 5);
    // What it adds of its own colour is a share of its strength, so that fades with it.
    expect(lights.lights()[0]!.add).toBe(LIGHT.blast.add);
    lights.step(LIGHT.blast.after / 2);
    expect(lights.lights()).toEqual([]);
  });

  it('a small explosion still reaches the least an explosion does, and a bigger one reaches further', () => {
    const lights = new BattleLights();
    lights.blast(0, 0, 1, 0.1);
    lights.blast(0, 0, 40, 0.1);
    const reaches = lights.lights().map((l) => l.reach);
    expect(reaches).toEqual([LIGHT.blast.min, 40 * LIGHT.blast.reach]);
  });

  it('a muzzle flash is a light at the muzzle for as long as the flash is drawn, by the size of the gun', () => {
    const lights = new BattleLights();
    lights.flash(50, -20, 'big', 0.07);
    lights.flash(60, 10, 'small', 0.04);
    lights.flash(70, 10, 'rifle', 0.03);
    const now = lights.lights();
    // The strongest first: the light package takes only so many.
    expect(now.map((l) => l.reach)).toEqual([LIGHT.flash.big.reach, LIGHT.flash.small.reach, LIGHT.flash.rifle.reach]);
    expect(now[0]).toMatchObject({ x: viewX(50, -20), y: viewY(50), z: LIGHT.flash.z, strength: LIGHT.flash.big.strength, add: LIGHT.flash.add, shadows: true });
    lights.step(0.035);
    expect(lights.lights().map((l) => l.reach)).toEqual([LIGHT.flash.big.reach, LIGHT.flash.small.reach]);
    lights.step(0.01);
    expect(lights.lights().map((l) => l.reach)).toEqual([LIGHT.flash.big.reach]);
    lights.step(0.03);
    expect(lights.lights()).toEqual([]);
  });

  it('a held frame (no time passing) keeps its lights', () => {
    const lights = new BattleLights();
    lights.flash(0, 0, 'small', 0.04);
    for (let i = 0; i < 100; i++) lights.step(0);
    expect(lights.lights()).toHaveLength(1);
  });

  const lane = (over: Partial<LaserLane>): LaserLane => ({ id: 1, x0: 200, y0: 50, sx: 150, sy: 50, x1: 50, y1: 50, half: 8, phase: 'beam', t: 0.5, span: 1, beam: 1, d: 30, struck: [], tile: -1, ...over });

  it("the laser tower's beam is a light along its length, from clear of its emitter to where it touches now", () => {
    const [line, ...more] = beamLines([lane({})]);
    expect(more).toEqual([]);
    // The lane runs back down the field from the tower (sim -x): the beam has raked 30 past the strike point.
    expect(line).toMatchObject({ x0: viewX(200 - LIGHT.beam.clear, 50), y0: viewY(200 - LIGHT.beam.clear), x1: viewX(120, 50), y1: viewY(120), z: LIGHT.beam.z, reach: LIGHT.beam.reach, strength: LIGHT.beam.strength, add: LIGHT.beam.add, shadows: true });
    expect(line!.color).toEqual(LIGHT.beam.color);
    expect(beamLines([lane({ d: 60 })])[0]).toMatchObject({ x1: viewX(90, 50), y1: viewY(90) });
  });

  it('there is no light from the targeting laser, nor from a beam that is over', () => {
    expect(beamLines([lane({ phase: 'aim' })])).toEqual([]);
    expect(beamLines([lane({ done: true })])).toEqual([]);
    expect(beamLines([])).toEqual([]);
    expect(beamLines([lane({ phase: 'aim' }), lane({ id: 2 }), lane({ id: 3, done: true })])).toHaveLength(1);
  });

  it('the test lights are eight that throw shadows, in a ring round the point', () => {
    const ring = testLights(100, -400);
    expect(ring).toHaveLength(8);
    for (const l of ring) {
      expect(l.shadows).toBe(true);
      expect(Math.hypot(l.x - 100, l.y + 400)).toBeCloseTo(LIGHT.test.ring, 6);
    }
    expect(LIGHT.casters).toBeGreaterThanOrEqual(8);
  });

  it("each kind of the battle's lights adds its own colour by a number of its own, and none at its heart on level ground goes past white", () => {
    const kinds = [LIGHT.blast, { ...LIGHT.flash, ...LIGHT.flash.big }, LIGHT.beam, LIGHT.test];
    for (const k of kinds) {
      expect(k.add).toBeGreaterThan(0);
      // What is laid over level ground at the light's heart, as a share of the light's colour: over 1 it starts toward white.
      expect(k.add * k.strength).toBeLessThanOrEqual(1);
    }
    expect(testLights(0, 0)[0]!.add).toBe(LIGHT.test.add);
  });
});

describe("the Behemoth's spotlights (lampLights)", () => {
  const RAD = Math.PI / 180;
  const L = LIGHT.lamps;
  /** A stock Class II at (100, 50) of the sim, heading up the screen, its turret dead ahead. */
  const hull = () => {
    const b = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth }).behemoth;
    Object.assign(b, { x: 100, y: 50, heading: 0 });
    b.turrets[0]!.angle = 0;
    return b;
  };
  const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  it("two on the prow's shoulders, either side of the centerline and turned a little outward, and one on the turret beside the barrel", () => {
    const b = hull();
    const [left, right, top] = lampLights(b, null);
    const front = b.chassis.length / 2 - L.prow.inset;
    // Up the screen is the sim's forward; the right of the screen its +y.
    expect([left!.x, left!.y]).toEqual([viewX(100 + front, 50 - L.prow.side), viewY(100 + front)]);
    expect([right!.x, right!.y]).toEqual([viewX(100 + front, 50 + L.prow.side), viewY(100 + front)]);
    expect(right!.x - left!.x).toBeCloseTo(2 * L.prow.side);
    expect(left!.spot!.bearing).toBeCloseTo(-L.prow.splay * RAD);
    expect(right!.spot!.bearing).toBeCloseTo(L.prow.splay * RAD);
    const pivot = b.turrets[0]!.def.pivot;
    expect(top!.x).toBeCloseTo(viewX(0, 50 + pivot.y + L.turret.side));
    expect(top!.y).toBeCloseTo(viewY(100 + pivot.x + L.turret.forward));
    expect(top!.spot!.bearing).toBeCloseTo(0);
    // Off the barrel's line by more than half the barrel's width, and over everything of the hull.
    expect(L.turret.side).toBeGreaterThan(3);
    expect(top!.z).toBeGreaterThan(HEIGHTS.behemoth.ring);
    expect(left!.z).toBeGreaterThan(HEIGHTS.behemoth.deck);
    for (const l of [left!, right!, top!]) expect(l.shadows).toBe(true);
    expect([left!.spot!.spread, top!.spot!.spread]).toEqual([L.prow.spread * RAD, L.turret.spread * RAD]);
    expect([left!.spot!.edge, top!.spot!.edge]).toEqual([L.prow.edge * RAD, L.turret.edge * RAD]);
  });

  it('the prow lamps turn with the hull, and the turret lamp with the turret, about its pivot', () => {
    const b = hull();
    b.heading = 0.4;
    b.turrets[0]!.angle = 1.2;
    const [left, right, top] = lampLights(b, null);
    expect(turned(left!.spot!.bearing - 0.4)).toBeCloseTo(-L.prow.splay * RAD);
    expect(turned(right!.spot!.bearing - 0.4)).toBeCloseTo(L.prow.splay * RAD);
    expect(top!.spot!.bearing).toBeCloseTo(1.6);
    // Still as far from the hull's middle as it was, and as far from the turret's pivot.
    const front = b.chassis.length / 2 - L.prow.inset;
    expect(Math.hypot(left!.x - viewX(0, 50), left!.y - viewY(100))).toBeCloseTo(Math.hypot(front, L.prow.side));
    const pivot = b.turrets[0]!.def.pivot;
    const at = { x: 100 + pivot.x * Math.cos(0.4) - pivot.y * Math.sin(0.4), y: 50 + pivot.x * Math.sin(0.4) + pivot.y * Math.cos(0.4) };
    expect(Math.hypot(top!.x - viewX(at.x, at.y), top!.y - viewY(at.x))).toBeCloseTo(Math.hypot(L.turret.forward, L.turret.side));
    // The beam points the way the lamp stands from the pivot, but for its step to the side.
    const way = Math.atan2(top!.x - viewX(at.x, at.y), -(top!.y - viewY(at.x)));
    expect(turned(way - 1.6)).toBeCloseTo(Math.atan2(L.turret.side, L.turret.forward));
  });

  it('a pale, slightly cool white, adding little of itself: three overlapping stay short of white', () => {
    const [r, g, b] = L.color;
    expect(r!).toBeGreaterThan(0.8);
    expect(g!).toBeGreaterThanOrEqual(r!);
    expect(b!).toBeGreaterThanOrEqual(g!);
    expect(L.add).toBeLessThanOrEqual(0.2);
    expect(3 * L.add * L.strength).toBeLessThan(0.5);
    for (const l of lampLights(hull(), null)) expect([l.color, l.strength, l.add]).toEqual([L.color, L.strength, L.add]);
  });

  it('no beam carries past what the sim lets the player see: by night its reach stops at the edge of sight, and without a limit it is its own', () => {
    const b = hull();
    expect(lampLights(b, null).map((l) => l.reach)).toEqual([L.prow.reach, L.prow.reach, L.turret.reach]);
    const sight = 140;
    for (const l of lampLights(b, sight)) {
      const out = Math.hypot(l.x - viewX(100, 50), l.y - viewY(100));
      expect(out + l.reach).toBeLessThanOrEqual(sight + 1e-9);
      expect(l.reach).toBeGreaterThan(sight - 40);
    }
    // A sight shorter than the hull leaves a lamp nothing to speak of, never a reach below nothing.
    for (const l of lampLights(b, 5)) expect(l.reach).toBe(1);
  });

  it('a lamp goes out with what carries it: the turret\'s with the turret, all three with the hull or its reactor', () => {
    const b = hull();
    const main = b.hardpoints.find((h) => h.slot.id === b.turrets[0]!.def.slot)!;
    main.integrity.hp = 0;
    const left = lampLights(b, null);
    expect(left.length).toBe(2);
    expect(left.every((l) => Math.abs(l.spot!.bearing) === L.prow.splay * RAD)).toBe(true);
    main.integrity.hp = 1;
    expect(lampLights(b, null).length).toBe(3);
    b.reactor.hp = 0;
    expect(lampLights(b, null)).toEqual([]);
    b.reactor.hp = 1;
    b.destroyed = true;
    expect(lampLights(b, null)).toEqual([]);
  });
});

describe("the vehicles' headlights (headlights)", () => {
  const RAD = Math.PI / 180;
  const H = LIGHT.headlights;
  const world = () => {
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth });
    w.encounter.off = true;
    return w;
  };

  it('the light tank and the jeep have them; a soldier and the laser tower have none', () => {
    expect(Object.keys(H.kinds).sort()).toEqual(['commandJeep', 'lightTank']);
    for (const id of Object.keys(H.kinds)) expect(ENEMIES[id as keyof typeof ENEMIES], id).toBeDefined();
    const w = world();
    const b = w.behemoth;
    spawnEnemy(w, 'infantry', b.x + 60, b.y);
    spawnEnemy(w, 'laserTower', b.x + 90, b.y + 40);
    expect(headlights(w.enemies, b, null, 8)).toEqual([]);
    spawnEnemy(w, 'lightTank', b.x + 80, b.y - 30);
    spawnEnemy(w, 'commandJeep', b.x + 100, b.y + 30);
    expect(headlights(w.enemies, b, null, 8).length).toBe(4);
  });

  it('a pair ahead of the vehicle, one either side of its middle, pointing the way it faces and turning with it', () => {
    const w = world();
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + 80, b.y - 30);
    const at = H.kinds.lightTank;
    tank.heading = 0;
    const [left, right] = headlights(w.enemies, b, null, 8);
    expect([left!.x, left!.y]).toEqual([viewX(tank.x + at.forward, tank.y - at.side), viewY(tank.x + at.forward)]);
    expect([right!.x, right!.y]).toEqual([viewX(tank.x + at.forward, tank.y + at.side), viewY(tank.x + at.forward)]);
    for (const l of [left!, right!]) expect([l.spot!.bearing, l.spot!.spread, l.spot!.edge, l.z, l.reach]).toEqual([0, H.spread * RAD, H.edge * RAD, at.z, H.reach]);
    // Turned to face the right of the screen: the pair is ahead of it that way, one above the other.
    tank.heading = Math.PI / 2;
    const [a, c] = headlights(w.enemies, b, null, 8);
    expect(a!.spot!.bearing).toBeCloseTo(Math.PI / 2);
    expect(a!.x).toBeCloseTo(viewX(0, tank.y + at.forward));
    expect(c!.x).toBeCloseTo(a!.x);
    expect(Math.abs(c!.y - a!.y)).toBeCloseTo(2 * at.side);
    // Clear of its own gun and turret.
    expect(at.z).toBeGreaterThan(HEIGHTS.lightTank.gun);
    expect(H.kinds.commandJeep.z).toBeGreaterThan(HEIGHTS.jeep.bonnet);
  });

  it("warmer, dimmer, and shorter than the hull's spotlights", () => {
    const L = LIGHT.lamps;
    expect(H.strength).toBeLessThan(L.strength);
    expect(H.reach).toBeLessThan(L.prow.reach / 2);
    expect(H.add * H.strength).toBeLessThan(L.add * L.strength);
    // Warm: more red than blue, where the spotlights are the other way.
    expect(H.color[0]!).toBeGreaterThan(H.color[2]! + 0.2);
    expect(L.color[2]!).toBeGreaterThan(L.color[0]!);
  });

  it('out when the vehicle is wrecked, while the sim hides it, and past what the sim lets the player see', () => {
    const w = world();
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + 80, b.y - 30);
    const jeep = spawnEnemy(w, 'commandJeep', b.x + 150, b.y + 30);
    expect(headlights(w.enemies, b, null, 8).length).toBe(4);
    // By night the hull sees 140: the jeep is past it.
    expect(headlights(w.enemies, b, 140, 8).length).toBe(2);
    jeep.hidden = true;
    expect(headlights(w.enemies, b, null, 8).length).toBe(2);
    destroyEnemy(w, tank, 'shot');
    expect(headlights(w.enemies, b, null, 8)).toEqual([]);
  });

  it("they come last for shadows: only as many throw any as the cap has room for, the nearest vehicle's first", () => {
    const w = world();
    const b = w.behemoth;
    const far = spawnEnemy(w, 'lightTank', b.x + 120, b.y - 30);
    const near = spawnEnemy(w, 'lightTank', b.x + 60, b.y + 20);
    spawnEnemy(w, 'commandJeep', b.x + 90, b.y + 30);
    const lit = headlights(w.enemies, b, null, 3);
    expect(lit.length).toBe(6);
    expect(lit.map((l) => l.shadows)).toEqual([true, true, true, false, false, false]);
    // Nearest first: the first pair is the near tank's, the last the far one's.
    expect(Math.hypot(lit[0]!.x - viewX(0, near.y), lit[0]!.y - viewY(near.x))).toBeLessThan(10);
    expect(Math.hypot(lit[5]!.x - viewX(0, far.y), lit[5]!.y - viewY(far.x))).toBeLessThan(10);
    // No room (a battle's blasts and the hull's lamps have the cap): every one glows without a shadow; none is left out.
    expect(headlights(w.enemies, b, null, 0).map((l) => l.shadows)).toEqual(Array(6).fill(false));
    expect(headlights(w.enemies, b, null, -2).every((l) => !l.shadows)).toBe(true);
    // The cap has room for the hull's three and some headlights when nothing else is alight.
    expect(LIGHT.casters - 3).toBeGreaterThan(0);
  });
});

describe('the drawing order under the light', () => {
  const picture = (depth: number) => ({ type: 'Image', depth, glows: false });
  const mark = (depth: number, type = 'Graphics') => ({ type, depth, glows: false });

  it('pictures of things under the light stay where they are: lit', () => {
    for (const depth of [-0.5, 0, 1, 2, 3, 3.2, 4.2, 4.5, 5, 5.6, 5.7]) {
      expect(overLight(picture(depth))).toBe(false);
      expect(litDepth(picture(depth))).toBe(depth);
      expect(litDepth({ type: 'Container', depth, glows: false })).toBe(depth);
      expect(litDepth({ type: 'Sprite', depth, glows: false })).toBe(depth);
    }
  });

  it('a mark, a label, or a glow drawn down among them comes up over the light, and stays under the veil', () => {
    for (const o of [mark(1.5), mark(1.5, 'BitmapText'), mark(2.2), mark(4.4), mark(5), mark(0, 'Rectangle'), { type: 'Image', depth: 1.95, glows: true }, { type: 'ParticleEmitter', depth: 2.3, glows: true }]) {
      expect(overLight(o)).toBe(true);
      expect(litDepth(o)).toBeGreaterThan(LIGHT_DEPTH);
      expect(litDepth(o)).toBeLessThan(VEIL_DEPTH);
    }
  });

  it('those that come up keep the order they had among themselves', () => {
    const depths = [-0.5, 0, 1.5, 1.95, 2.2, 2.3, 4.4, 5, 5.7];
    const up = depths.map((d) => litDepth(mark(d)));
    // Under the ground's own depth there is nothing to order: they share a place.
    for (let i = 2; i < up.length; i++) expect(up[i]!).toBeGreaterThan(up[i - 1]!);
  });

  it('what is over the light already is left alone, and the pass can be made every frame', () => {
    for (const depth of [LIGHT_DEPTH, 5.85, 5.9, 5.96, 6, 7, 90]) expect(litDepth(mark(depth))).toBe(depth);
    for (const depth of [1.5, 4.4, 5]) {
      const once = litDepth(mark(depth));
      expect(litDepth(mark(once))).toBe(once);
    }
  });

  it('the light lies under the veil, and what the lights add lies straight over it, under every mark that came up', () => {
    expect(LIGHT_DEPTH).toBeLessThan(VEIL_DEPTH);
    expect(ADDED_DEPTH).toBeGreaterThan(LIGHT_DEPTH);
    for (const depth of [-0.5, 0, 1.5, 5, 5.7]) expect(litDepth(mark(depth))).toBeGreaterThan(ADDED_DEPTH);
    expect(litDepth({ type: 'Image', depth: 0, glows: true })).toBeGreaterThan(ADDED_DEPTH);
  });
});

describe('the sim knows nothing of the light', () => {
  /** Every source file under sim/ and content/, by its path, as text. */
  const pure = Object.entries(import.meta.glob<string>(['../../src/sim/**/*.ts', '../../src/content/**/*.ts'], { query: '?raw', import: 'default', eager: true }));
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const imports = (text: string) => [...code(text).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);

  it('nothing under sim/ or content/ imports the light, the pilot, its params, or the light package', () => {
    // The layers test (tests/layers.test.ts) already holds sim/ and content/ to no package and nothing of render/ or config: this names the light's own.
    const problems: string[] = [];
    for (const [file, text] of pure) {
      for (const spec of imports(text)) if (/@html-games\/light|render\/|lightSwitch|\/config$/.test(spec)) problems.push(`${file} imports ${spec}`);
      if (/\b(lightFromUrl|sunFromUrl|lightPilot|timeOfDay|sunOf)\b/.test(code(text))) problems.push(`${file} names a reader of the light`);
    }
    expect(pure.length).toBeGreaterThan(20);
    expect(pure.flatMap(([, text]) => imports(text)).length).toBeGreaterThan(50);
    expect(problems).toEqual([]);
  });

  it("the light's table is read by nothing under sim/, and by nothing else under content/", () => {
    const readers = pure.filter(([file, text]) => !file.endsWith('content/tuning.ts') && /\bLIGHT\b/.test(code(text)));
    expect(readers.map(([file]) => file)).toEqual([]);
    // And the table is there to be read.
    const tuning = pure.find(([file]) => file.endsWith('content/tuning.ts'));
    expect(code(tuning![1])).toMatch(/export const LIGHT\b/);
  });
});
