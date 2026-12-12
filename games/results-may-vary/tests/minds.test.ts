// Minds of their own and a mind swapped (SPEC 7.7, 8.5, 11.8, 16.1): a loose subject goes by its temper (an enraged
// one attacks the scientist, a timid one runs, one between wanders), and a swapped pair, made by hand as the swap
// will make it: the player drives the rat with a rat's abilities, the scientist's body acts as the rat's mind
// would, and either dying while swapped kills the scientist.

import { describe, expect, it } from 'vitest';
import type { Body } from '../src/sim/body.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { hurt } from '../src/sim/harm.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, step } from '../src/sim/step.ts';
import { playScene } from '../src/tools/scenes.ts';
import { IDS, LOWER, testState, UPPER } from './helpers.ts';

const me = (s: GameState) => s.bodies[IDS.scientist]!;

function ticks(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) step(s);
}

/** Rat 1 loose on the lower floor at x (mm). */
function looseRat(s: GameState, x: number): Body {
  const rat = s.bodies[IDS.rats[0]]!;
  rat.place = 'loose';
  rat.x = x;
  return rat;
}

/** Swap the scientist's mind into `b`, as the swap does: the minds' ids, the driven body, wits, temper, nerve. */
function swap(s: GameState, b: Body): void {
  const own = me(s);
  own.mind = b.id;
  b.mind = 0;
  s.scientist.body = b.id;
  for (const k of ['wits', 'temper', 'nerve'] as const) [own[k], b[k]] = [b[k], own[k]];
}

describe('a loose subject by its temper (SPEC 8.5, 11.8, 16.1)', () => {
  it('enraged to 7, it goes for the scientist it notices and attacks', () => {
    const s = testState();
    const rat = looseRat(s, 9500);
    rat.temper = 7;
    for (let i = 0; i < 200 && rat.fight.strike === null; i++) step(s);
    expect(rat.fight.strike?.target).toBe(IDS.scientist);
    expect(Math.abs(rat.x - me(s).x)).toBeLessThanOrEqual(750);
    expect(s.known.lines.some((l) => sayLine(l) === 'Rat 1 attacked Test Applicant.')).toBe(true);
  });

  it('of low temper it runs from the scientist, and strikes nothing', () => {
    const s = testState();
    const rat = looseRat(s, 7500);
    ticks(s, 30);
    expect(rat.x).toBeGreaterThan(9500);
    expect(rat.motion).toBe('walk');
    ticks(s, 500);
    expect(rat.fight.strike).toBeNull();
    expect(me(s).harm).toBe(0);
  });

  it('between, it wanders and lets the scientist be', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    boar.place = 'loose';
    boar.temper = 5;
    boar.x = 8000;
    const xs = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      step(s);
      xs.add(boar.x);
    }
    expect(xs.size).toBeGreaterThan(10);
    expect(boar.fight.strike).toBeNull();
  });

  it('notices nobody on another floor', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    boar.place = 'loose';
    boar.x = 8000;
    me(s).y = (UPPER + 1) * 1000;
    me(s).x = 8500;
    ticks(s, 400);
    expect(boar.fight.strike).toBeNull();
  });
});

describe('bolting after a breakout (SPEC 11.8, provisional)', () => {
  it('the breakout sets a game hour of bolting', () => {
    const run = playScene('wrong');
    const boar = run.state.bodies.find((b) => b.species === 'boar')!;
    expect(boar.place).toBe('loose');
    expect(boar.boltUntil).not.toBeNull();
    expect(boar.boltUntil! - run.state.tick).toBeGreaterThan(290);
    expect(boar.boltUntil! - run.state.tick).toBeLessThanOrEqual(300);
  });

  it('bolting, a boar of temper 7 beside the scientist runs and strikes nothing; after the hour its temper takes over', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    boar.place = 'loose';
    boar.x = me(s).x + 1500;
    boar.boltUntil = 300;
    ticks(s, 40);
    expect(boar.x).toBeGreaterThan(me(s).x + 4000);
    ticks(s, 259);
    expect(boar.fight.strike).toBeNull();
    expect(me(s).harm).toBe(0);
    // Its hour over, with the scientist in reach of its notice, it comes back and attacks.
    boar.x = me(s).x + 5000;
    for (let i = 0; i < 300 && boar.fight.strike === null; i++) step(s);
    expect(boar.fight.strike?.target).toBe(IDS.scientist);
  });

  it('bolting, it strikes back at what strikes it', () => {
    const s = testState();
    const boar = s.bodies[IDS.boar]!;
    boar.place = 'loose';
    boar.x = 15_000;
    boar.y = (UPPER + 1) * 1000;
    boar.boltUntil = 10_000;
    const rat = looseRat(s, 14_500);
    rat.y = (UPPER + 1) * 1000;
    rat.temper = 9;
    rat.speed = 10;
    for (let i = 0; i < 400 && boar.fight.strike === null; i++) step(s);
    expect(boar.fight.strike?.target).toBe(rat.id);
  });
});

describe('a mind swapped (SPEC 7.7)', () => {
  /** The scientist's mind in Rat 1, loose at the workbench's use cell. */
  function swapped(): { s: GameState; rat: Body } {
    const s = testState();
    const rat = looseRat(s, 3500);
    swap(s, rat);
    return { s, rat };
  }

  it('the player drives the rat at its pace; the keys leave the scientist’s body alone', () => {
    const { s, rat } = swapped();
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(true);
    ticks(s, 4);
    expect(rat.x).toBe(3500 + 4 * 125);
    expect(applyCommand(s, { c: 'goto', x: 12, y: LOWER })).toBe(true);
    for (let i = 0; i < 200 && s.scientist.walk; i++) step(s);
    expect(rat.x).toBe(12_500);
  });

  it('a rat has no hands and climbs no ladder: no station, no bed, no climbing', () => {
    const { s, rat } = swapped();
    const before = hashState(s);
    expect(applyCommand(s, { c: 'use', fixture: IDS.fixture.workbench })).toBe(false);
    expect(applyCommand(s, { c: 'use' })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 16, y: LOWER, use: IDS.fixture.console })).toBe(false);
    expect(applyCommand(s, { c: 'climb', dir: -1 })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 5, y: UPPER })).toBe(false);
    expect(hashState(s)).toBe(before);
    expect(rat.place).toBe('loose');
  });

  it('shut in the rack, the rat goes nowhere', () => {
    const { s, rat } = swapped();
    rat.place = 'rack';
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 6, y: LOWER })).toBe(false);
  });

  it("the scientist's body acts as the rat's mind would: it runs from what it notices and strikes nothing", () => {
    const { s } = swapped();
    const own = me(s);
    expect(own.temper).toBe(2);
    const x = own.x;
    ticks(s, 40);
    // The player's rat is beside it, to the west: it ran east.
    expect(own.x).toBeGreaterThan(x + 1000);
    ticks(s, 500);
    expect(own.fight.strike).toBeNull();
  });

  it('the rat dying while swapped kills the scientist', () => {
    const { s, rat } = swapped();
    hurt(s, rat, 100, 'spark');
    expect(s.ending?.kind).toBe('killed');
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Rat 1 took a discharge and did not survive it. The mind of Test Applicant was in that body at the time, and did not outlast it.');
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(false);
  });

  it("the scientist's own body dying while swapped kills the scientist, though the rat lives", () => {
    const { s, rat } = swapped();
    hurt(s, me(s), 100, 'cold');
    expect(s.ending?.kind).toBe('killed');
    expect(rat.harm).toBe(0);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Test Applicant was overcome by the cold. The mind of Test Applicant, then elsewhere, did not outlast it.');
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(false);
  });

  it('another rat dying is no ending', () => {
    const { s } = swapped();
    hurt(s, s.bodies[IDS.rats[1]]!, 100, 'heat');
    expect(s.ending).toBeNull();
  });
});
