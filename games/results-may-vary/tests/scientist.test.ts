// The scientist driven (SPEC 7.2, 18.4, 18.5): walking and climbing by held keys, falling off an edge, never inside
// rock, using what is in front, a walk to a place and a held key cancelling it, a refused command changing nothing,
// a run replayed from its record; and the animals pacing in their room, still while asleep or held fast.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CELL } from '../src/content/cells.ts';
import { boxOf, type Body } from '../src/sim/body.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import type { GameState, Recorded } from '../src/sim/state.ts';
import { hashState, run, step } from '../src/sim/step.ts';
import { isSolid, setCell } from '../src/sim/world.ts';
import { IDS, LOWER, testState, UPPER } from './helpers.ts';

const me = (s: GameState) => s.bodies[IDS.scientist]!;

function ticks(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) step(s);
}

/** Step until `done` or `max` ticks. */
function until(s: GameState, done: () => boolean, max = 2000): void {
  for (let i = 0; i < max && !done(); i++) step(s);
}

/** The cells a body's box overlaps, worked out apart from the sim's own collision. */
function overlaps(b: Body): { x: number; y: number }[] {
  const box = boxOf(b.species, b.mass);
  const half = box.shares ? 250 : box.w * 500;
  const h = box.shares ? 1 : box.h;
  const out: { x: number; y: number }[] = [];
  for (let x = Math.floor((b.x - half) / 1000); x <= Math.floor((b.x + half - 1) / 1000); x++) {
    for (let y = Math.floor((b.y - h * 1000) / 1000); y <= Math.floor((b.y - 1) / 1000); y++) out.push({ x, y });
  }
  return out;
}

/** The test state with a hole in the upper floor at x 6, down into the lower level. */
function withHole(): GameState {
  const s = testState();
  for (let y = 5; y <= 8; y++) setCell(s.world, 6, y, CELL.air);
  return s;
}

describe('walking and climbing by held keys (SPEC 7.2)', () => {
  it('walks 100 mm a tick at speed 4 while held, and stops on release', () => {
    const s = testState();
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(true);
    ticks(s, 10);
    expect(me(s).x).toBe(6500);
    expect(me(s).motion).toBe('walk');
    expect(applyCommand(s, { c: 'stop' })).toBe(true);
    ticks(s, 10);
    expect(me(s).x).toBe(6500);
    expect(me(s).motion).toBe('still');
    expect(applyCommand(s, { c: 'move', dir: -1 })).toBe(true);
    ticks(s, 1);
    expect(me(s)).toMatchObject({ x: 6400, facing: -1 });
  });

  it('stops flush against a wall', () => {
    const s = testState();
    applyCommand(s, { c: 'move', dir: 1 });
    ticks(s, 300);
    // The chamber's west wall is column 17.
    expect(me(s).x).toBe(16_500);
  });

  it('climbs the ladder at 50 mm a tick to the floor above, no further, and walks off it', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 10, y: LOWER });
    until(s, () => s.scientist.walk === null);
    expect(me(s)).toMatchObject({ x: 10_500, y: (LOWER + 1) * 1000 });
    applyCommand(s, { c: 'climb', dir: -1 });
    ticks(s, 1);
    expect(me(s).y).toBe((LOWER + 1) * 1000 - 50);
    ticks(s, 69);
    expect(me(s).y).toBe((LOWER + 1) * 1000 - 3500);
    expect(me(s).motion).toBe('climb');
    ticks(s, 200);
    expect(me(s).y).toBe((UPPER + 1) * 1000);
    applyCommand(s, { c: 'move', dir: -1 });
    ticks(s, 30);
    expect(me(s)).toMatchObject({ x: 7500, y: (UPPER + 1) * 1000 });
  });

  it('holds a rung between rows, and climbs down to the floor', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 10, y: LOWER });
    until(s, () => s.scientist.walk === null);
    applyCommand(s, { c: 'climb', dir: -1 });
    ticks(s, 30);
    applyCommand(s, { c: 'stop' });
    const y = me(s).y;
    ticks(s, 20);
    expect(me(s).y).toBe(y);
    expect(me(s).motion).toBe('climb');
    applyCommand(s, { c: 'climb', dir: 1 });
    ticks(s, 100);
    expect(me(s).y).toBe((LOWER + 1) * 1000);
  });

  it('falls off an edge, is seen falling, and lands on the floor below', () => {
    const s = withHole();
    me(s).x = 4500;
    me(s).y = (UPPER + 1) * 1000;
    applyCommand(s, { c: 'move', dir: 1 });
    let fell = false;
    until(s, () => {
      fell ||= me(s).motion === 'fall';
      return fell && me(s).motion !== 'fall';
    });
    expect(fell).toBe(true);
    expect(me(s).y).toBe((LOWER + 1) * 1000);
    expect(Math.floor(me(s).x / 1000)).toBe(6);
  });

  it('never walks over a gap one cell wide: it drops into it', () => {
    const s = testState();
    setCell(s.world, 7, LOWER + 1, CELL.air);
    applyCommand(s, { c: 'move', dir: 1 });
    ticks(s, 60);
    expect(me(s)).toMatchObject({ x: 7500, y: (LOWER + 2) * 1000 });
  });

  it('never leaves a body inside a solid cell, whatever keys are held', () => {
    const dir = fc.constantFrom(-1 as const, 1 as const);
    const held = fc.oneof(
      dir.map((d) => ({ c: 'move', dir: d }) as Command),
      dir.map((d) => ({ c: 'climb', dir: d }) as Command),
      fc.constant({ c: 'stop' } as Command),
    );
    fc.assert(
      fc.property(fc.array(fc.tuple(held, fc.integer({ min: 1, max: 40 })), { maxLength: 12 }), fc.boolean(), (plan, upper) => {
        const s = withHole();
        if (upper) me(s).y = (UPPER + 1) * 1000;
        for (const [cmd, n] of plan) {
          applyCommand(s, cmd);
          for (let i = 0; i < n; i++) {
            step(s);
            for (const b of s.bodies) for (const c of overlaps(b)) expect(isSolid(s.world, c.x, c.y), `body ${b.id} in ${c.x},${c.y}`).toBe(false);
          }
        }
      }),
      { seed: 11, numRuns: 60 },
    );
  });
});

describe('using what is in front (SPEC 7.3, 19.3)', () => {
  it('is refused away from a use cell, and for a fixture that does nothing yet', () => {
    const s = testState();
    const before = hashState(s);
    expect(applyCommand(s, { c: 'use' })).toBe(false);
    expect(applyCommand(s, { c: 'use', fixture: IDS.fixture.workbench })).toBe(false);
    expect(applyCommand(s, { c: 'use', fixture: IDS.fixture.cabinet })).toBe(false);
    expect(applyCommand(s, { c: 'use', fixture: 99 })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 14, y: UPPER, use: IDS.fixture.cabinet })).toBe(false);
    // A goto's use must name the fixture whose use cell it walks to.
    expect(applyCommand(s, { c: 'goto', x: 4, y: LOWER, use: IDS.fixture.workbench })).toBe(false);
    expect(hashState(s)).toBe(before);
  });

  it('walks there and uses it on arrival, sets at, and moving away clears it', () => {
    const s = testState();
    expect(applyCommand(s, { c: 'goto', x: 3, y: LOWER, use: IDS.fixture.workbench })).toBe(true);
    expect(s.scientist.at).toBeNull();
    until(s, () => s.scientist.walk === null);
    expect(s.scientist.at).toBe(IDS.fixture.workbench);
    expect(me(s).x).toBe(3500);
    ticks(s, 10);
    expect(s.scientist.at).toBe(IDS.fixture.workbench);
    // Using it again changes nothing, so it is refused.
    expect(applyCommand(s, { c: 'use' })).toBe(false);
    applyCommand(s, { c: 'move', dir: 1 });
    ticks(s, 1);
    expect(s.scientist.at).toBeNull();
    applyCommand(s, { c: 'stop' });
    // Back on the use cell, E uses what is in front.
    applyCommand(s, { c: 'goto', x: 3, y: LOWER });
    until(s, () => s.scientist.walk === null);
    expect(applyCommand(s, { c: 'use' })).toBe(true);
    expect(s.scientist.at).toBe(IDS.fixture.workbench);
  });

  it('uses the console from a walk up and down the level', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 16, y: LOWER, use: IDS.fixture.console });
    until(s, () => s.scientist.walk === null);
    expect(s.scientist.at).toBe(IDS.fixture.console);
  });

  it('a held key cancels a walk', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 15, y: LOWER, use: undefined });
    ticks(s, 3);
    expect(s.scientist.walk).not.toBeNull();
    expect(applyCommand(s, { c: 'move', dir: -1 })).toBe(true);
    expect(s.scientist.walk).toBeNull();
    const x = me(s).x;
    ticks(s, 5);
    expect(me(s).x).toBe(x - 500);
  });
});

describe('a refused command changes nothing, and a run replays (SPEC 18.5)', () => {
  it('refuses what would change nothing', () => {
    const s = testState();
    const before = hashState(s);
    expect(applyCommand(s, { c: 'stop' })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 5, y: LOWER })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 5.5, y: LOWER })).toBe(false);
    expect(applyCommand(s, { c: 'move', dir: 0 as 1 })).toBe(false);
    expect(hashState(s)).toBe(before);
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(true);
    const moving = hashState(s);
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(false);
    expect(hashState(s)).toBe(moving);
  });

  it('a run replayed from its record gives the same hash, held keys and all', () => {
    const given: { at: number; cmd: Command }[] = [
      { at: 2, cmd: { c: 'move', dir: 1 } },
      { at: 30, cmd: { c: 'stop' } },
      { at: 31, cmd: { c: 'stop' } }, // refused: nothing held
      { at: 35, cmd: { c: 'goto', x: 10, y: LOWER } },
      { at: 90, cmd: { c: 'climb', dir: -1 } },
      { at: 150, cmd: { c: 'stop' } },
      { at: 160, cmd: { c: 'climb', dir: 1 } },
      { at: 300, cmd: { c: 'goto', x: 3, y: LOWER, use: IDS.fixture.workbench } },
      { at: 301, cmd: { c: 'speed', n: 4 } },
    ];
    const live = testState();
    const record: Recorded[] = [];
    while (live.tick < 500) {
      for (const g of given) if (g.at === live.tick && applyCommand(live, g.cmd)) record.push({ at: live.tick, cmd: g.cmd });
      step(live);
    }
    expect(record.map((r) => r.cmd.c)).toEqual(['move', 'stop', 'goto', 'climb', 'stop', 'climb', 'goto', 'speed']);
    expect(live.scientist.at).toBe(IDS.fixture.workbench);
    expect(hashState(run(testState(), record, 500))).toBe(hashState(live));
  });
});

describe('the animals (SPEC 8.8, 9.1)', () => {
  it('the boar paces inside its pen, and a subject inside the chamber', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    const rat = s.bodies[IDS.rats[0]]!;
    rat.place = 'chamber';
    rat.x = 19_500;
    const seen = { boar: new Set<number>(), rat: new Set<number>() };
    for (let i = 0; i < 3000; i++) {
      step(s);
      for (const c of overlaps(boar)) expect(c.x >= 22 && c.x <= 28, `boar at ${c.x}`).toBe(true);
      for (const c of overlaps(rat)) expect(c.x >= 18 && c.x <= 20, `rat at ${c.x}`).toBe(true);
      expect(boar.y).toBe((LOWER + 1) * 1000);
      seen.boar.add(boar.x);
      seen.rat.add(rat.x);
    }
    expect(seen.boar.size).toBeGreaterThan(10);
    expect(seen.rat.size).toBeGreaterThan(10);
    // The rats in the rack stay where they are.
    for (const id of IDS.rats.slice(1)) expect(s.bodies[id]!.x).toBe(13_500);
  });

  it('a loose one wanders the floors, never into rock', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    boar.place = 'loose';
    const xs = new Set<number>();
    for (let i = 0; i < 3000; i++) {
      step(s);
      for (const c of overlaps(boar)) expect(isSolid(s.world, c.x, c.y)).toBe(false);
      xs.add(boar.x);
    }
    expect(xs.size).toBeGreaterThan(10);
  });

  it('nothing moves while asleep or held fast', () => {
    for (const field of ['asleep', 'heldFast'] as const) {
      const s = testState();
      const boar = s.bodies[IDS.boar]!;
      boar[field] = true;
      const x = boar.x;
      ticks(s, 500);
      expect(boar.x, field).toBe(x);
    }
  });

  it('moves each at its own speed', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    let step1 = 0;
    for (let i = 0; i < 500 && step1 === 0; i++) {
      const x = boar.x;
      step(s);
      step1 = Math.abs(boar.x - x);
    }
    // Speed 6: 150 mm a tick.
    expect(step1).toBe(150);
  });
});
