// The core (SPEC 18.3–18.5): the same setup gives the same state; a run replays from its record; a refused command
// changes nothing; commands land only at tick boundaries. And the seams the rest is built on: the clock's time of
// day, a body's box, the grid's helpers, and the site's guarantees on the island as made.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CELL, solidKind } from '../src/content/cells.ts';
import { boxOf, feetCell, makeBody } from '../src/sim/body.ts';
import { timeOf } from '../src/sim/clock.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { makeIsland } from '../src/sim/island/index.ts';
import { newGame } from '../src/sim/newGame.ts';
import { streamsFor } from '../src/sim/rng.ts';
import type { Recorded, Setup } from '../src/sim/state.ts';
import { hashState, replay, run, step } from '../src/sim/step.ts';
import { isSolid, kindAt, ladderAt, setCell, standable } from '../src/sim/world.ts';
import { IDS, LOWER, testState, UPPER } from './helpers.ts';

const SETUP: Setup = { seed: 'core-1', applicant: '' };

describe('the same setup gives the same state', () => {
  it('at the start and after a stretch of ticks', () => {
    expect(hashState(newGame(SETUP))).toBe(hashState(newGame(SETUP)));
    const a = run(newGame(SETUP), [], 200);
    const b = run(newGame(SETUP), [], 200);
    expect(hashState(a)).toBe(hashState(b));
    expect(a.tick).toBe(200);
  });

  it('is plain JSON', () => {
    const s = newGame(SETUP);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('names a blank applicant, and keeps a typed one', () => {
    expect(newGame(SETUP).applicant.length).toBeGreaterThan(0);
    expect(newGame({ seed: 'core-1', applicant: 'P. Okafor' }).applicant).toBe('P. Okafor');
  });
});

describe('run and replay (SPEC 18.5)', () => {
  /** A session as the page runs one: commands given between ticks, the applied ones recorded where they landed. */
  function session(setup: Setup, given: { at: number; cmd: Command }[], ticks: number) {
    const s = newGame(setup);
    const record: Recorded[] = [];
    while (s.tick < ticks) {
      for (const g of given) if (g.at === s.tick && applyCommand(s, g.cmd)) record.push({ at: s.tick, cmd: g.cmd });
      step(s);
    }
    return { s, record };
  }

  it('replaying a record gives the same hash as the run it came from', () => {
    const given: { at: number; cmd: Command }[] = [
      { at: 3, cmd: { c: 'speed', n: 2 } },
      { at: 5, cmd: { c: 'speed', n: 2 } }, // refused: already 2×
      { at: 9, cmd: { c: 'move', dir: 1 } },
      { at: 12, cmd: { c: 'speed', n: 4 } },
      { at: 40, cmd: { c: 'use' } },
      { at: 41, cmd: { c: 'speed', n: 1 } },
    ];
    const live = session(SETUP, given, 120);
    expect(live.record.length).toBeGreaterThan(0);
    expect(hashState(replay(SETUP, live.record, 120))).toBe(hashState(live.s));
  });

  it('applies a command recorded at tick t when the state is at t, before step t + 1, and never late', () => {
    const record: Recorded[] = [{ at: 3, cmd: { c: 'speed', n: 2 } }];
    const s = run(newGame(SETUP), record, 2);
    expect(s.clock.speed).toBe(1);
    run(s, record, 3);
    expect(s.tick).toBe(3);
    expect(s.clock.speed).toBe(2);
    // A record entry already behind the state is skipped, not applied at the next boundary.
    const t = run(newGame(SETUP), [], 10);
    run(t, [{ at: 4, cmd: { c: 'speed', n: 4 } }], 20);
    expect(t.clock.speed).toBe(1);
  });

  it('a step applies no command: only the boundary does', () => {
    const a = newGame(SETUP);
    const b = newGame(SETUP);
    step(a);
    expect(applyCommand(b, { c: 'speed', n: 2 })).toBe(true);
    step(b);
    expect(a.clock.speed).toBe(1);
    expect(b.clock.speed).toBe(2);
  });
});

describe('a refused command changes nothing (SPEC 18.5)', () => {
  const dir = fc.constantFrom(-1 as const, 1 as const);
  const id = fc.integer({ min: -2, max: 12 });
  const command: fc.Arbitrary<Command> = fc.oneof(
    dir.map((d) => ({ c: 'move', dir: d }) as Command),
    dir.map((d) => ({ c: 'climb', dir: d }) as Command),
    fc.constant({ c: 'stop' } as Command),
    fc.record({ x: id, y: id }).map(({ x, y }) => ({ c: 'goto', x, y }) as Command),
    fc.option(id, { nil: undefined }).map((f) => (f === undefined ? { c: 'use' } : { c: 'use', fixture: f }) as Command),
    fc.constantFrom(1 as const, 2 as const, 4 as const).map((n) => ({ c: 'speed', n }) as Command),
    fc.record({ case: fc.constantFrom('ray', 'long', 'box', 'none'), piece: id, x: id, y: id }).map(({ case: c, piece, x, y }) => ({ c: 'build', build: { case: c, placed: [{ piece, x, y, r: 0 }], laid: [], fitted: [] } }) as Command),
    id.map((device) => ({ c: 'pickup', device }) as Command),
    fc.constantFrom<Command>({ c: 'recharge' }, { c: 'mount' }, { c: 'unmount' }, { c: 'trial' }, { c: 'release' }),
    id.map((body) => ({ c: 'load', body }) as Command),
    fc.constantFrom(1 as const, 2 as const, 3 as const).map((n) => ({ c: 'dose', n }) as Command),
  );

  it('on the hand-built state, for any command', () => {
    fc.assert(
      fc.property(fc.array(command, { maxLength: 8 }), (cmds) => {
        const s = testState();
        for (const cmd of cmds) {
          const before = hashState(s);
          if (!applyCommand(s, cmd)) expect(hashState(s), JSON.stringify(cmd)).toBe(before);
          step(s);
        }
      }),
      { seed: 7, numRuns: 100 },
    );
  });

  it('speed is refused when it is already set, or not 1, 2, or 4', () => {
    const s = newGame(SETUP);
    expect(applyCommand(s, { c: 'speed', n: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'speed', n: 3 as 1 })).toBe(false);
    expect(applyCommand(s, { c: 'speed', n: 4 })).toBe(true);
  });
});

describe('the clock (SPEC 4.3)', () => {
  it('starts at 06:00 on day 1 and turns the day at 06:00', () => {
    expect(timeOf(0)).toEqual({ day: 1, hour: 6, minute: 0 });
    expect(timeOf(5)).toEqual({ day: 1, hour: 6, minute: 1 });
    expect(timeOf(300)).toEqual({ day: 1, hour: 7, minute: 0 });
    expect(timeOf(18 * 300)).toEqual({ day: 1, hour: 0, minute: 0 });
    expect(timeOf(7199)).toEqual({ day: 1, hour: 5, minute: 59 });
    expect(timeOf(7200)).toEqual({ day: 2, hour: 6, minute: 0 });
  });
});

describe('a body (SPEC 8.2)', () => {
  it("takes its box from its species' size and the cube root of its mass", () => {
    expect(boxOf('human', 70_000)).toEqual({ w: 1, h: 2, shares: false });
    expect(boxOf('rat', 300)).toEqual({ w: 1, h: 1, shares: true });
    expect(boxOf('boar', 100_000)).toEqual({ w: 2, h: 1, shares: false });
    expect(boxOf('boar', 250_000)).toEqual({ w: 3, h: 2, shares: false });
    expect(boxOf('boar', 350_000)).toEqual({ w: 4, h: 2, shares: false });
    // A rat grown to the boar's size no longer shares a cell.
    expect(boxOf('rat', 300 * 64).shares).toBe(false);
  });

  it('stands with its feet in the cell it was made in', () => {
    const b = makeBody(0, 'human', 0, 5, 11, 'free');
    expect(b).toMatchObject({ x: 5500, y: 12000, mass: 70_000, scaleMass: 70_000, wits: 8 });
    expect(feetCell(b)).toEqual({ x: 5, y: 11 });
    expect(feetCell({ ...b, y: 11_500 })).toEqual({ x: 5, y: 11 });
  });
});

describe('the grid (SPEC 5.1, 7.2)', () => {
  it('reads air above the sea line and basalt from it down, outside the grid', () => {
    const s = testState();
    expect(kindAt(s.world, -1, 3)).toBe(CELL.air);
    expect(kindAt(s.world, s.world.w, s.world.seaRow)).toBe(CELL.basalt);
    expect(kindAt(s.world, 3, s.world.h + 2)).toBe(CELL.basalt);
  });

  it('bumps rev on a change, and only on a change', () => {
    const s = testState();
    setCell(s.world, 5, 10, CELL.rubble);
    expect(s.world.rev).toBe(1);
    setCell(s.world, 5, 10, CELL.rubble);
    setCell(s.world, -1, 0, CELL.rubble);
    expect(s.world.rev).toBe(1);
    expect(isSolid(s.world, 5, 10)).toBe(true);
  });

  it('a body stands on a solid floor or on a ladder, with room for its height', () => {
    const s = testState();
    expect(standable(s, 5, LOWER, 2)).toBe(true);
    expect(standable(s, 5, LOWER - 1, 2)).toBe(false); // in the air over the floor
    expect(standable(s, 10, 7, 2)).toBe(true); // on the ladder in the shaft
    expect(standable(s, 10, UPPER, 2)).toBe(true);
    expect(standable(s, 5, UPPER, 4)).toBe(false); // too tall for the room
    expect(ladderAt(s, 10, 7)?.id).toBe(IDS.fixture.ladder);
    expect(standable(s, 19, LOWER, 2)).toBe(true); // in the chamber
  });
});

describe("the island's site meets its guarantees (sim/island/site.ts), as generated", () => {
  for (const seed of ['site-1', 'site-2', 'site-3']) {
    it(seed, () => {
      const w = makeIsland(seed, streamsFor(seed));
      const { tube, cave, surface } = w.site;
      const open = (x: number, y: number) => !solidKind(kindAt(w, x, y));
      const rock = (x: number, y: number) => solidKind(kindAt(w, x, y)) && kindAt(w, x, y) !== CELL.magma;
      expect(w.w).toBe(192);
      expect(w.h).toBe(108);
      expect(w.seaRow).toBe(52);
      expect(tube.w >= 20 && tube.w <= 40 && (tube.h === 2 || tube.h === 3)).toBe(true);
      const floor = tube.y + tube.h;
      expect(w.seaRow - floor).toBeGreaterThanOrEqual(4);
      for (let x = tube.x; x < tube.x + tube.w; x++) {
        expect(rock(x, floor), `floor at ${x}`).toBe(true);
        expect(rock(x, tube.y - 1) && rock(x, tube.y - 2), `roof at ${x}`).toBe(true);
        expect(tube.y - surface[x]!, `surface over ${x}`).toBeGreaterThanOrEqual(3);
        expect(tube.y - surface[x]!, `surface over ${x}`).toBeLessThanOrEqual(25);
      }
      for (let x = tube.x - 10; x < tube.x + tube.w + 10; x++) for (let y = floor; y < floor + 8; y++) expect(rock(x, y), `under the tube at ${x},${y}`).toBe(true);
      expect(cave.w >= 5 && cave.h >= 3).toBe(true);
      for (let x = cave.x; x < cave.x + cave.w; x++) for (let y = cave.y; y < cave.y + cave.h; y++) expect(open(x, y)).toBe(true);
      // Above the water at the sea line, so its floor is below the sea line, under the tube's.
      expect(cave.y + cave.h).toBeLessThanOrEqual(w.seaRow);
      const mouthEast = kindAt(w, cave.x + cave.w, w.seaRow) === CELL.sea && open(cave.x + cave.w, w.seaRow - 1);
      const mouthWest = kindAt(w, cave.x - 1, w.seaRow) === CELL.sea && open(cave.x - 1, w.seaRow - 1);
      expect(mouthEast || mouthWest, 'the cave opens on the sea').toBe(true);
      const landward = mouthEast ? cave.x : cave.x + cave.w - 1;
      expect(Math.min(Math.abs(landward - tube.x), Math.abs(landward - (tube.x + tube.w - 1)))).toBeLessThanOrEqual(30);
    });
  }
});
