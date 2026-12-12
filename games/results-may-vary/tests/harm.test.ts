// Harm and what follows from it (SPEC 7.2, 7.6, 7.7, 8.3, 4.6): the pace of each state, stations refused badly
// hurt, harm breaking off work and waking a sleeper, down and rising, death and the run's ending, falls, mending.
// On the hand-built state (tests/helpers.ts).

import { describe, expect, it } from 'vitest';
import { CELL } from '../src/content/cells.ts';
import type { Body } from '../src/sim/body.ts';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../src/sim/clock.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { harmState, heal, hurt } from '../src/sim/harm.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, step } from '../src/sim/step.ts';
import { climbPace, walkPace } from '../src/sim/walk.ts';
import { setCell } from '../src/sim/world.ts';
import { IDS, LOWER, testState, UPPER } from './helpers.ts';

const me = (s: GameState) => s.bodies[IDS.scientist]!;

function ticks(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) step(s);
}

function until(s: GameState, done: () => boolean, max = 3000): void {
  for (let i = 0; i < max && !done(); i++) step(s);
}

/** Step to the first tick of the next game hour, so mending (on the hour) is counted from there. */
function toHour(s: GameState): void {
  while (s.tick % TICKS_PER_HOUR !== 1) step(s);
}

const lastLine = (s: GameState) => s.known.lines.at(-1)!;

describe("harm's pace (SPEC 7.7, every body)", () => {
  it('well walks at its speed, hurt at three-quarters, badly hurt at half and climbs at half', () => {
    const s = testState();
    const b = me(s);
    const boar = s.bodies[IDS.boar]!;
    expect([walkPace(s, b), climbPace(b), walkPace(s, boar)]).toEqual([100, 50, 150]);
    hurt(s, b, 30, 'fall');
    hurt(s, boar, 30, 'blow');
    expect(harmState(b)).toBe('hurt');
    expect([walkPace(s, b), climbPace(b), walkPace(s, boar)]).toEqual([75, 50, 112]);
    hurt(s, b, 30, 'fall');
    expect(harmState(b)).toBe('badly');
    expect([walkPace(s, b), climbPace(b)]).toEqual([50, 25]);
  });

  it('the scientist hurt walks 75 mm a tick by a held key', () => {
    const s = testState();
    hurt(s, me(s), 35, 'heat');
    applyCommand(s, { c: 'move', dir: 1 });
    ticks(s, 10);
    expect(me(s).x).toBe(5500 + 750);
  });
});

describe('stations and harm (SPEC 7.3, 7.7)', () => {
  it('taking harm breaks off station work', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 3, y: LOWER, use: IDS.fixture.workbench });
    until(s, () => s.scientist.at !== null);
    expect(s.scientist.at).toBe(IDS.fixture.workbench);
    hurt(s, me(s), 5, 'spark');
    expect(s.scientist.at).toBeNull();
  });

  it('hurt still works a station; badly hurt works neither the workbench nor the console, but may lie down', () => {
    const s = testState();
    hurt(s, me(s), 59, 'fall');
    applyCommand(s, { c: 'goto', x: 3, y: LOWER, use: IDS.fixture.workbench });
    until(s, () => s.scientist.at !== null);
    expect(s.scientist.at).toBe(IDS.fixture.workbench);
    hurt(s, me(s), 60 - me(s).harm, 'fall');
    expect(harmState(me(s))).toBe('badly');
    const before = hashState(s);
    expect(applyCommand(s, { c: 'use', fixture: IDS.fixture.workbench })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 16, y: LOWER, use: IDS.fixture.console })).toBe(false);
    expect(hashState(s)).toBe(before);
    me(s).x = 16_500;
    expect(applyCommand(s, { c: 'use', fixture: IDS.fixture.console })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 3, y: UPPER, use: IDS.fixture.bed })).toBe(true);
  });
});

describe('down, and rising (SPEC 7.7, 16.1)', () => {
  it('at 90 it lies down, refuses every command, and writes the line', () => {
    const s = testState();
    applyCommand(s, { c: 'move', dir: 1 });
    ticks(s, 3);
    hurt(s, me(s), 90, 'blow');
    expect(me(s).motion).toBe('down');
    expect(s.scientist.drive).toBeNull();
    expect(sayLine(lastLine(s))).toBe('Test Applicant collapsed and lay still.');
    const x = me(s).x;
    const before = hashState(s);
    for (const cmd of [{ c: 'move', dir: 1 }, { c: 'stop' }, { c: 'goto', x: 3, y: LOWER }, { c: 'use' }] as const) expect(applyCommand(s, cmd)).toBe(false);
    expect(hashState(s)).toBe(before);
    ticks(s, 100);
    expect(me(s)).toMatchObject({ x, motion: 'down' });
  });

  it('rises at 89 after 2 game hours, unless harmed again', () => {
    const s = testState();
    hurt(s, me(s), 95, 'fall');
    ticks(s, 599);
    expect(me(s).harm).toBe(95);
    ticks(s, 1);
    expect(me(s)).toMatchObject({ harm: 89, motion: 'still' });
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(true);

    const t = testState();
    hurt(t, me(t), 92, 'fall');
    ticks(t, 300);
    hurt(t, me(t), 1, 'blow');
    ticks(t, 599);
    expect(me(t)).toMatchObject({ harm: 93, motion: 'down' });
    ticks(t, 1);
    expect(me(t)).toMatchObject({ harm: 89, motion: 'still' });
  });

  it('a ladder holds no one down: the scientist falls off it', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 10, y: LOWER - 3 });
    until(s, () => s.scientist.walk === null);
    expect(me(s).y).toBe((LOWER - 2) * 1000);
    hurt(s, me(s), 90, 'blow');
    ticks(s, 20);
    expect(me(s)).toMatchObject({ y: (LOWER + 1) * 1000, motion: 'down' });
  });
});

describe('death (SPEC 7.7, 4.6, 8.7)', () => {
  it('the scientist at 100 is killed: the run ends at that tick, and the notebook says so', () => {
    const s = testState();
    ticks(s, 7);
    hurt(s, me(s), 100, 'heat');
    expect(harmState(me(s))).toBe('dead');
    expect(s.ending).toEqual({ kind: 'killed', tick: 7 });
    expect(lastLine(s).phrases[0]!.key).toBe('body.dead.heat');
    expect(sayLine(lastLine(s))).toBe('Test Applicant was overcome by the heat.');
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(false);
  });

  it('the dead take no more harm, mend nothing, and never move', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    boar.place = 'loose';
    hurt(s, boar, 100, 'wither');
    expect(s.ending).toBeNull();
    expect(sayLine(lastLine(s))).toBe('Subject 1 (boar) wasted away where they lay.');
    const lines = s.known.lines.length;
    hurt(s, boar, 10, 'blow');
    heal(s, boar, 50);
    expect(boar.harm).toBe(100);
    expect(s.known.lines.length).toBe(lines);
    const { x, y } = boar;
    ticks(s, TICKS_PER_DAY);
    expect(boar).toMatchObject({ x, y, harm: 100, motion: 'down' });
  });

  it('a heal that takes a body out of down gets it up', () => {
    const s = testState();
    hurt(s, me(s), 91, 'scald');
    heal(s, me(s), 5);
    expect(me(s)).toMatchObject({ harm: 86, motion: 'still' });
  });
});

describe('harm wakes a sleeper (SPEC 7.6)', () => {
  it('the scientist asleep in bed, harmed, wakes', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 3, y: UPPER, use: IDS.fixture.bed });
    until(s, () => s.clock.asleep);
    hurt(s, me(s), 5, 'cold');
    expect(s.clock.asleep).toBe(false);
    expect(me(s)).toMatchObject({ asleep: false, motion: 'still' });
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(true);
  });
});

describe('falls (SPEC 7.2, 8.3)', () => {
  /** A shaft at x 30-33, open from the top of the grid to row 12, floored at row 13; `b` dropped from `cells` up. */
  function drop(s: GameState, b: Body, cells: number): void {
    for (let y = 0; y <= 12; y++) for (let x = 30; x <= 33; x++) setCell(s.world, x, y, CELL.air);
    b.place = 'loose';
    b.x = 31_000;
    b.y = (13 - cells) * 1000;
    until(s, () => b.motion !== 'fall' && b.y === 13_000, 200);
    expect(b.y).toBe(13_000);
  }

  it('2 cells harm nothing; each cell more does 2 + mass ÷ 50 kg: 3 to the scientist, 4 to the boar, none to a rat', () => {
    const cases: [number, number, number][] = [
      [IDS.scientist, 2, 0],
      [IDS.scientist, 3, 3],
      [IDS.scientist, 4, 6],
      [IDS.boar, 2, 0],
      [IDS.boar, 3, 4],
      [IDS.boar, 5, 12],
      [IDS.rats[0], 3, 0],
      [IDS.rats[0], 9, 0],
    ];
    for (const [id, cells, harm] of cases) {
      const s = testState();
      const b = s.bodies[id]!;
      drop(s, b, cells);
      expect(b.harm, `${b.species} ${cells}`).toBe(harm);
      expect(b.fallFrom).toBeNull();
    }
  });

  it('a body carried in hand takes no fall harm, though the scientist carrying it falls', () => {
    const s = testState();
    const rat = s.bodies[IDS.rats[0]]!;
    // Heavy enough (5 kg) that a fall of its own would harm it.
    rat.mass = 5000;
    rat.place = 'carried';
    s.scientist.hand = { kind: 'body', id: rat.id };
    drop(s, me(s), 6);
    expect(me(s).harm).toBe(12);
    expect(rat).toMatchObject({ harm: 0, fallFrom: null, place: 'carried' });
  });

  it('a long fall can down or kill', () => {
    const s = testState();
    drop(s, me(s), 11);
    // 9 cells beyond 2, at 3 each.
    expect(me(s).harm).toBe(27);
    const t = testState();
    hurt(t, me(t), 80, 'blow');
    drop(t, me(t), 11);
    expect(harmState(me(t))).toBe('dead');
    expect(t.ending?.kind).toBe('killed');
    expect(sayLine(lastLine(t))).toBe('Test Applicant fell from a height and did not survive the landing.');
  });
});

describe('mending (SPEC 7.7, 16.1)', () => {
  it('the scientist mends 1 a game hour awake', () => {
    const s = testState();
    toHour(s);
    hurt(s, me(s), 20, 'blow');
    ticks(s, 3 * TICKS_PER_HOUR);
    expect(me(s).harm).toBe(17);
  });

  it('and 3 a game hour asleep in bed', () => {
    const s = testState();
    applyCommand(s, { c: 'goto', x: 3, y: UPPER, use: IDS.fixture.bed });
    until(s, () => s.clock.asleep);
    toHour(s);
    // Harm wakes; the sleeper lies down again.
    hurt(s, me(s), 20, 'blow');
    expect(applyCommand(s, { c: 'use', fixture: IDS.fixture.bed })).toBe(true);
    ticks(s, 3 * TICKS_PER_HOUR);
    expect(me(s).harm).toBe(11);
  });

  it('every other body mends 5 a game day', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    hurt(s, boar, 20, 'blow');
    ticks(s, TICKS_PER_DAY);
    expect(boar.harm).toBe(15);
  });

  it('nothing mends while down', () => {
    const s = testState();
    hurt(s, me(s), 95, 'blow');
    ticks(s, 599);
    expect(me(s).harm).toBe(95);
  });
});
