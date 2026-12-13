// The seam M0 is built on (SPEC 7.1, 7.7, 8.2, 8.8, 9.1, 16.1, 18.3): harm and its states, the species' numbers and
// the bodies made from them, a tick's noises, a carried body, a door jammed shut, the fight stream, and the cells a
// seed makes. Shapes only: nothing here follows from harm, makes a noise, or jams a door in play.

import { describe, expect, it } from 'vitest';
import { HARM } from '../src/content/harm.ts';
import { SPECIES } from '../src/content/species.ts';
import { boxOf, feetCell, makeBody } from '../src/sim/body.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { harmState, heal, hurt } from '../src/sim/harm.ts';
import { madeCells } from '../src/sim/made.ts';
import { newGame } from '../src/sim/newGame.ts';
import { noise } from '../src/sim/noise.ts';
import { findPath } from '../src/sim/path.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { run, step } from '../src/sim/step.ts';
import { climbs, walkStep } from '../src/sim/walk.ts';
import { doorStuckAt, fixtureBy } from '../src/sim/world.ts';
import { IDS, LOWER, testState } from './helpers.ts';

describe('harm (SPEC 7.7)', () => {
  it('has its thresholds as data', () => {
    expect(HARM).toEqual({ hurt: 30, badly: 60, down: 90, dead: 100 });
  });

  it("names a body's state at each threshold's edges", () => {
    const b = makeBody(1, 'rat', 1, 5, LOWER, 'loose');
    const at = (harm: number) => harmState({ ...b, harm });
    expect([at(0), at(29)]).toEqual(['well', 'well']);
    expect([at(30), at(59)]).toEqual(['hurt', 'hurt']);
    expect([at(60), at(89)]).toEqual(['badly', 'badly']);
    expect([at(90), at(99)]).toEqual(['down', 'down']);
    expect(at(100)).toBe('dead');
  });

  it('hurt adds and holds at 100, where a dead body stays; heal takes off and holds at 0 on a living one', () => {
    const s = testState();
    const b = s.bodies[IDS.boar]!;
    expect(b.harm).toBe(0);
    hurt(s, b, 40, 'fall');
    expect(b.harm).toBe(40);
    heal(s, b, 30);
    expect(b.harm).toBe(10);
    heal(s, b, 200);
    expect(b.harm).toBe(0);
    hurt(s, b, 70, 'blow');
    hurt(s, b, 70, 'blow');
    expect(b.harm).toBe(100);
    heal(s, b, 30);
    expect(b.harm).toBe(100);
  });

  it('neither takes a negative amount', () => {
    const s = testState();
    const b = s.bodies[IDS.boar]!;
    hurt(s, b, 50, 'heat');
    hurt(s, b, -20, 'cold');
    expect(b.harm).toBe(50);
    heal(s, b, -20);
    expect(b.harm).toBe(50);
  });
});

describe("the species' numbers (SPEC 7.1, 8.8, 9.1)", () => {
  it('the scientist: SPEC 7.1', () => {
    expect(SPECIES.human).toMatchObject({ mass: 70_000, strength: 40_000, speed: 4, sight: 5, hearing: 5, smell: 5, wits: 8, nerve: 5, temper: 3, heatMin: 50, heatMax: 400 });
    expect(boxOf('human', SPECIES.human.mass)).toEqual({ w: 1, h: 2, shares: false });
    // Fists, + 0 (SPEC 16.1's gear).
    expect(SPECIES.human).toMatchObject({ weapon: 0, armour: 0 });
  });

  it('the lab rat: SPEC 8.8', () => {
    expect(SPECIES.rat).toMatchObject({ mass: 300, speed: 5, smell: 7, wits: 1, nerve: 2, temper: 2, heatMin: 50, heatMax: 400 });
  });

  it('the feral boar: SPEC 9.1', () => {
    expect(SPECIES.boar).toMatchObject({ mass: 100_000, wits: 3, weapon: 15, smell: 8, armour: 2 });
  });

  it("strength the spec doesn't give is mass × the plan's lift: four-legged 1.5 (SPEC 8.2)", () => {
    expect(SPECIES.rat.strength).toBe(450);
    expect(SPECIES.boar.strength).toBe(150_000);
  });

  it('every sense, nerve, and temper is 0 to 10, and nothing is negative but a heat', () => {
    for (const sp of Object.values(SPECIES)) {
      for (const k of ['speed', 'sight', 'hearing', 'smell', 'wits', 'nerve', 'temper'] as const) {
        expect(sp[k], `${sp.id} ${k}`).toBeGreaterThanOrEqual(0);
        expect(sp[k], `${sp.id} ${k}`).toBeLessThanOrEqual(10);
      }
      for (const k of ['strength', 'weapon', 'armour'] as const) expect(Number.isInteger(sp[k]) && sp[k] >= 0, `${sp.id} ${k}`).toBe(true);
      expect(sp.heatMin).toBeLessThan(sp.heatMax);
    }
  });

  it('a body is made with its species’ numbers, unharmed, holding its own mind', () => {
    for (const sp of Object.values(SPECIES)) {
      const b = makeBody(4, sp.id, 1, 5, LOWER, 'loose');
      const { strength, sight, hearing, smell, nerve, heatMin, heatMax, weapon, armour } = sp;
      expect(b).toMatchObject({ strength, sight, hearing, smell, nerve, heatMin, heatMax, weapon, armour, harm: 0, mind: 4 });
    }
  });

  it('the scientist drives body 0, their own, at the start', () => {
    const s = newGame({ seed: 'seam-1', applicant: '' });
    expect(s.scientist.body).toBe(0);
    expect(s.bodies[0]).toMatchObject({ id: 0, species: 'human', mind: 0 });
    expect(s.scientist.hand).toBeNull();
  });
});

describe("a tick's noises and the run's ending", () => {
  it('start empty and null', () => {
    const s = newGame({ seed: 'seam-1', applicant: '' });
    expect(s.noises).toEqual([]);
    expect(s.ending).toBeNull();
  });

  it('noises are empty after a step that made none, on a generated state and a hand-built one', () => {
    const s = run(newGame({ seed: 'seam-1', applicant: '' }), [], 20);
    expect(s.noises).toEqual([]);
    const t = testState();
    step(t);
    expect(t.noises).toEqual([]);
  });

  it('a noise is appended, and gone at the start of the next step', () => {
    const s = newGame({ seed: 'seam-1', applicant: '' });
    noise(s, { kind: 'bang', x: 5500, y: 12_000, device: 1 });
    noise(s, { kind: 'blow', x: 6500, y: 12_000, body: 7 });
    expect(s.noises).toEqual([
      { kind: 'bang', x: 5500, y: 12_000, device: 1 },
      { kind: 'blow', x: 6500, y: 12_000, body: 7 },
    ]);
    step(s);
    expect(s.noises).toEqual([]);
  });
});

describe('a carried body', () => {
  it('neither falls nor paces', () => {
    const s = testState();
    const rat = s.bodies[IDS.rats[0]]!;
    // At the height of a hand, over the lab's floor: nothing under it.
    rat.place = 'carried';
    rat.x = 5500;
    rat.y = LOWER * 1000;
    const loose = s.bodies[IDS.rats[1]]!;
    loose.place = 'loose';
    loose.x = 6500;
    loose.y = LOWER * 1000;
    for (let i = 0; i < 200; i++) step(s);
    expect(rat).toMatchObject({ x: 5500, y: LOWER * 1000, motion: 'still', facing: 1 });
    // The loose one beside it fell to the floor, and has wandered.
    expect(loose.y).toBe((LOWER + 1) * 1000);
    expect(loose.x).not.toBe(6500);
  });
});

describe('a door jammed shut', () => {
  /** The hand-built lab with the scientist in the pen, east of the chamber's door (x 21, rows 10 and 11). */
  function penned() {
    const s = testState();
    const me = s.bodies[IDS.scientist]!;
    me.x = 24_500;
    const boar = s.bodies[IDS.boar]!;
    const door = fixtureBy(s, IDS.fixture.door)!;
    return { s, me, boar, door };
  }
  const mover = (s: ReturnType<typeof testState>, id: number) => {
    const b = s.bodies[id]!;
    return { h: boxOf(b.species, b.mass).h, climbs: climbs(b), speed: b.speed };
  };

  it('is no bar while it is not stuck', () => {
    const { s, me, boar } = penned();
    expect(doorStuckAt(s, 21, LOWER)).toBe(false);
    expect(findPath(s, feetCell(me), { x: 19, y: LOWER }, mover(s, IDS.scientist))).not.toBeNull();
    expect(findPath(s, feetCell(boar), { x: 19, y: LOWER }, mover(s, IDS.boar))).not.toBeNull();
    for (let i = 0; i < 60; i++) walkStep(s, me, -1, 100);
    expect(me.x).toBeLessThan(21_000);
    for (let i = 0; i < 60; i++) walkStep(s, boar, -1, 100);
    expect(boar.x).toBeLessThan(21_000);
  });

  it('blocks walking and paths, for the scientist and the boar', () => {
    const { s, me, boar, door } = penned();
    door.stuck = true;
    expect(doorStuckAt(s, 21, LOWER)).toBe(true);
    expect(doorStuckAt(s, 21, LOWER - 1)).toBe(true);
    expect(doorStuckAt(s, 21, LOWER - 2)).toBe(false); // the wall over it
    expect(doorStuckAt(s, 22, LOWER)).toBe(false);
    expect(findPath(s, feetCell(me), { x: 19, y: LOWER }, mover(s, IDS.scientist))).toBeNull();
    expect(findPath(s, feetCell(me), { x: 21, y: LOWER }, mover(s, IDS.scientist))).toBeNull();
    expect(findPath(s, feetCell(boar), { x: 19, y: LOWER }, mover(s, IDS.boar))).toBeNull();
    // A walk there is refused; a held key stops flush against it.
    expect(applyCommand(s, { c: 'goto', x: 19, y: LOWER })).toBe(false);
    expect(applyCommand(s, { c: 'move', dir: -1 })).toBe(true);
    for (let i = 0; i < 60; i++) step(s);
    expect(me.x).toBe(22_500);
    for (let i = 0; i < 60; i++) walkStep(s, boar, -1, 100);
    expect(boar.x).toBe(23_000); // two cells long: its west edge on the door
    // From the chamber's side too.
    me.x = 19_500;
    for (let i = 0; i < 60; i++) walkStep(s, me, 1, 100);
    expect(me.x).toBe(20_500);
  });

  it('a stuck door that is not in the way changes nothing', () => {
    const a = testState();
    const b = testState();
    fixtureBy(b, IDS.fixture.door)!.stuck = true;
    for (const s of [a, b]) {
      applyCommand(s, { c: 'goto', x: 14, y: LOWER });
      for (let i = 0; i < 150; i++) step(s);
    }
    expect(b.bodies).toEqual(a.bodies);
  });
});

describe('the streams (SPEC 18.3)', () => {
  it('end with the fight stream, the pieces stream, and the vials stream, in every run', () => {
    expect(STREAMS.slice(-3)).toEqual(['fights', 'pieces', 'vials']);
    const s = newGame({ seed: 'seam-1', applicant: '' });
    expect(s.rng.fights).toBeDefined();
    expect(s.rng.pieces).toBeDefined();
    expect(s.rng.vials).toBeDefined();
  });
});

describe('the cells a seed makes', () => {
  for (const seed of ['seam-1', 'seam-2']) {
    it(`${seed}: as a new game has them, and unchanged by play`, () => {
      const s = newGame({ seed, applicant: '' });
      const made = madeCells(seed);
      expect(made).toEqual(s.world.cells);
      expect(made).not.toBe(s.world.cells);
      // Play: the scientist walks, the day runs, and a cell is changed.
      applyCommand(s, { c: 'move', dir: 1 });
      run(s, [], 300);
      const i = s.world.cells.findIndex((k, j) => k !== made[j]);
      expect(i).toBe(-1);
      s.world.cells[0] = s.world.cells[0]! + 1;
      expect(madeCells(seed)[0]).toBe(made[0]);
      expect(madeCells(seed)).toEqual(newGame({ seed, applicant: '' }).world.cells);
    });
  }

  it('is the seed’s, whichever was asked for last', () => {
    const one = madeCells('seam-1').slice();
    expect(madeCells('seam-2')).not.toEqual(one);
    expect(madeCells('seam-1')).toEqual(one);
  });
});
