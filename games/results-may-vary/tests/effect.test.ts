// How a device works (SPEC 10.7, 10.9), on whole numbers: SPEC 10.7's worked example for what is built, invert,
// growth and shrink undoing each other less rounding, spread never more than a step, passing effects undone
// exactly, lasting ones stacking. On the hand-built state; time runs through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOOK } from '../src/content/hook.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS } from '../src/content/looks.ts';
import type { ModifierId } from '../src/content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import { grown, land, principleFor, rawSteps, rollSpread, shrunk, stepsOn, targetLoses } from '../src/sim/hook/effect.ts';
import { meet, tickHook } from '../src/sim/hook/index.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import { emptyHook, emptyKnown } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { IDS, testState } from './helpers.ts';

const RAT = { mass: 300, wits: 1 };
const SPECIMEN_9 = { mass: 310_000, wits: 3 };

function deal(s: GameState, cores: PrincipleId[], mods: ModifierId[]): void {
  s.laws = {
    cores: cores.map((principle, i) => ({ look: CORE_LOOKS[i]!.id, principle, hum: HUMS[i]!, smell: CORE_SMELLS[PRINCIPLES[principle].group][0]! })),
    mods: mods.map((modifier, i) => ({ look: MOD_LOOKS[i]!.id, modifier, smell: MOD_SMELLS[i]! })),
    flaws: [],
  };
  s.hook = emptyHook();
  s.known = emptyKnown();
  s.hook.stock = [...s.laws.cores.map((c) => c.look), ...s.laws.mods.map((m) => m.look)].map((kind) => ({ kind, n: 2 }));
  for (const st of s.hook.stock) meet(s, st.kind);
}

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

/** The trials stream set so the next use rolls this spread. */
function spreadNext(s: GameState, want: number): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`spread-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === want) {
      s.rng.trials = r;
      return;
    }
  }
}

/** Device `n` of these kinds, mounted, with this subject in and this dose set; its flaw never shows. */
function ready(s: GameState, n: number, core: string, mods: string[], subject: number, dose: 1 | 2 | 3): void {
  s.hook.devices.push({ n, core, mods, charges: HOOK.charges, where: 'mount', at: null, dial: 1 });
  s.known.devices.push({ n, parts: [core, ...mods], trials: [], flaws: [] });
  s.laws.flaws.push({ device: n, flaw: 'misfire', odds: 1_000_000_000 });
  s.hook.chamber.device = n;
  s.scientist.at = IDS.fixture.console;
  expect(applyCommand(s, { c: 'load', body: subject })).toBe(true);
  advance(s, HOOK.loadTicks);
  if (dose !== s.hook.chamber.dose) applyCommand(s, { c: 'dose', n: dose });
}

function trial(s: GameState, spread: number): void {
  spreadNext(s, spread);
  expect(applyCommand(s, { c: 'trial' })).toBe(true);
  advance(s, HOOK.trialTicks);
}

describe("SPEC 10.7's worked example, for what is built", () => {
  it('Device 12, the growth core with invert, is shrink: on a 300 g rat at dose 2, 150 g; 200 g a step weaker, 120 g a step stronger', () => {
    const p = principleFor('growth', 1);
    expect(p).toBe('shrink');
    const raw = rawSteps(2, 0, 0);
    expect(stepsOn(p, raw, RAT, 0, false)).toBe(2);
    expect(shrunk(300, stepsOn(p, raw, RAT, 0, false))).toBe(150);
    expect(shrunk(300, stepsOn(p, raw, RAT, -1, false))).toBe(200);
    expect(shrunk(300, stepsOn(p, raw, RAT, 1, false))).toBe(120);
  });

  it('on Specimen 9, 310 kg: 1 step, 206 kg', () => {
    const steps = stepsOn('shrink', rawSteps(2, 0, 0), SPECIMEN_9, 0, false);
    expect(steps).toBe(1);
    expect(Math.floor(shrunk(310_000, steps) / 1000)).toBe(206);
  });

  for (const [spread, grams] of [
    [0, 150],
    [-1, 200],
    [1, 120],
  ] as const) {
    it(`fired in the chamber, spread ${spread}: Rat 1 weighs ${grams} g`, () => {
      const s = testState();
      deal(s, ['growth', 'heat'], ['invert', 'amplify']);
      const violet = s.laws.cores[0]!.look;
      const copper = s.laws.mods[0]!.look;
      ready(s, 12, violet, [copper], IDS.rats[0]!, 2);
      trial(s, spread);
      expect(s.bodies[IDS.rats[0]!]!.mass).toBe(grams);
      expect(s.bodies[IDS.rats[0]!]!.scaleMass).toBe(grams);
      expect(sayLine(s.known.lines[0]!)).toBe(`Trial 1. Rat 1. Device 12, dose 2. Mass 300 g → ${grams} g; smaller.`);
    });
  }

  it('fired in the chamber on a 310 kg subject: 206 kg', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['invert', 'amplify']);
    s.bodies[IDS.boar]!.mass = 310_000;
    s.bodies[IDS.boar]!.scaleMass = 310_000;
    ready(s, 12, s.laws.cores[0]!.look, [s.laws.mods[0]!.look], IDS.boar, 2);
    trial(s, 0);
    expect(sayLine(s.known.lines[0]!)).toBe('Trial 1. Subject 1 (boar). Device 12, dose 2. Mass 310 kg → 206 kg; smaller.');
  });
});

describe('the steps (SPEC 10.7)', () => {
  it('invert twice is no invert; three times is invert', () => {
    for (const p of ['growth', 'haste', 'heat', 'enrage', 'set'] as const) {
      expect(principleFor(p, 0)).toBe(p);
      expect(principleFor(p, 2)).toBe(p);
      expect(principleFor(p, 3)).toBe(PRINCIPLES[p].opposite);
    }
  });

  it('a body principle loses a step over 100 kg and two over 1,000 kg; a mind principle one on wits 2 or under; matter reads nothing', () => {
    expect(targetLoses('growth', { mass: 100_000, wits: 3 })).toBe(0);
    expect(targetLoses('growth', { mass: 100_001, wits: 3 })).toBe(1);
    expect(targetLoses('growth', { mass: 1_000_001, wits: 3 })).toBe(2);
    expect(targetLoses('enrage', { mass: 300, wits: 2 })).toBe(1);
    expect(targetLoses('enrage', { mass: 300, wits: 3 })).toBe(0);
    expect(targetLoses('heat', { mass: 5_000_000, wits: 0 })).toBe(0);
  });

  it('amplify adds two steps and damp takes two; the clamp holds steps to 0 to 6', () => {
    expect(rawSteps(3, 1, 0)).toBe(5);
    expect(rawSteps(1, 0, 1)).toBe(-1);
    expect(stepsOn('growth', rawSteps(3, 2, 0), RAT, 1, false)).toBe(6);
    expect(stepsOn('growth', rawSteps(1, 0, 1), RAT, -1, false)).toBe(0);
    expect(stepsOn('growth', rawSteps(3, 0, 0), RAT, 0, true)).toBe(2); // reached by kin: a step less
  });

  it('growth then shrink at the same steps gives the mass back, less rounding', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5_000_000 }), fc.integer({ min: 1, max: 6 }), (m, k) => {
        const back = shrunk(grown(m, k), k);
        expect(back).toBeLessThanOrEqual(m);
        expect(back).toBeGreaterThanOrEqual(m - 1);
      }),
      { seed: 3, numRuns: 500 },
    );
  });

  it('spread never moves the steps more than one either way, and shows about 1 use in 6 each way', () => {
    const r = makeRng('spread', 'trials');
    const seen = [0, 0, 0];
    for (let i = 0; i < 6000; i++) {
      const v = rollSpread(r);
      expect([-1, 0, 1]).toContain(v);
      seen[v + 1]!++;
    }
    expect(seen[0]).toBeGreaterThan(850);
    expect(seen[0]).toBeLessThan(1150);
    expect(seen[2]).toBeGreaterThan(850);
    expect(seen[2]).toBeLessThan(1150);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 2 }), fc.integer({ min: 1, max: 2_000_000 }), (dose, a, d, mass) => {
        const raw = rawSteps(dose, a, d);
        const plain = stepsOn('growth', raw, { mass, wits: 3 }, 0, false);
        for (const sp of [-1, 1]) expect(Math.abs(stepsOn('growth', raw, { mass, wits: 3 }, sp, false) - plain)).toBeLessThanOrEqual(1);
      }),
      { seed: 5, numRuns: 300 },
    );
  });
});

describe('the effect on the body (SPEC 10.4, 10.7 step 9)', () => {
  const landing = (body: number, principle: PrincipleId, steps: number, lasting = PRINCIPLES[principle].lasting) => ({ at: 0, trial: 1, body, principle, steps, lasting, echo: false });

  it('lasting effects stack: grown twice is grown twice', () => {
    const s = testState();
    const rat = IDS.rats[0]!;
    land(s, landing(rat, 'growth', 2));
    land(s, landing(rat, 'growth', 2));
    expect(s.bodies[rat]!.mass).toBe(1200);
    expect(s.bodies[rat]!.scaleMass).toBe(1200);
    expect(s.hook.effects).toEqual([]);
  });

  it('a passing growth that ends after a lasting shrink landed keeps the shrink (never 1 g)', () => {
    const s = testState();
    const boar = IDS.boar;
    const b = s.bodies[boar]!;
    land(s, landing(boar, 'growth', 3, false)); // growth with fade: 100 kg to 250 kg, for a while
    expect(b.mass).toBe(250_000);
    land(s, landing(boar, 'shrink', 3)); // a lasting shrink in between
    expect(b.mass).toBe(100_000);
    advance(s, 3 * HOOK.fadeStepTicks + 1);
    expect(s.hook.effects).toEqual([]);
    expect(b.mass).toBe(40_000); // what 100 kg shrunk three steps is
  });

  it('a passing growth alone comes off to the gram', () => {
    const s = testState();
    const rat = IDS.rats[0]!;
    const b = s.bodies[rat]!;
    b.mass = 301;
    land(s, landing(rat, 'growth', 1, false));
    expect(b.mass).toBe(451);
    advance(s, HOOK.fadeStepTicks + 1);
    expect(b.mass).toBe(301);
  });

  it('overlapping haste and slow that reach the stat’s end leave the speed as it was', () => {
    const s = testState();
    const rat = IDS.rats[0]!;
    const b = s.bodies[rat]!;
    b.speed = 8;
    land(s, { ...landing(rat, 'slow', 3), trial: 1 }); // 5
    expect(b.speed).toBe(5);
    land(s, { ...landing(rat, 'haste', 6), trial: 2 }); // 8 - 3 + 6 is 11: held at 10
    expect(b.speed).toBe(10);
    advance(s, 3 * 600 + 1); // the slow ends: 8 + 6 is still past 10
    expect(b.speed).toBe(10);
    advance(s, 3 * 600);
    expect(s.hook.effects).toEqual([]);
    expect(b.speed).toBe(8);
  });

  it('passing effects end after their time and are undone exactly', () => {
    const s = testState();
    const rat = IDS.rats[0]!;
    const b = s.bodies[rat]!;
    const before = JSON.stringify(b);
    land(s, landing(rat, 'haste', 3));
    land(s, landing(rat, 'lighten', 1));
    land(s, landing(rat, 'freeze', 2));
    land(s, landing(rat, 'enrage', 2));
    land(s, landing(rat, 'set', 2));
    land(s, landing(rat, 'drain', 1));
    land(s, landing(rat, 'hide', 1));
    expect(b.speed).toBe(6); // 5 + 3 - 2
    expect(b.scaleMass).toBe(150);
    expect(b.mass).toBe(300);
    expect(b.heat).toBe(375 - 200);
    expect(b.temper).toBe(6);
    expect(b.heldFast && b.asleep && b.unseen).toBe(true);
    advance(s, 101); // an effect ends on the tick its time is up
    expect(b.asleep).toBe(false); // drain: 20 minutes a step
    expect(b.heldFast).toBe(true); // set: 40 minutes at 2 steps
    advance(s, 100);
    expect(b.heldFast).toBe(false);
    advance(s, 3 * 600);
    expect(JSON.stringify(b)).toBe(before);
    expect(s.hook.effects).toEqual([]);
  });

  it('fix makes a passing effect last; fade makes a lasting one pass, 2 hours a step', () => {
    const s = testState();
    const [r1, r2] = [IDS.rats[0]!, IDS.rats[1]!];
    land(s, landing(r1, 'weigh', 1, true));
    land(s, landing(r2, 'growth', 1, false));
    expect(s.bodies[r1]!.scaleMass).toBe(600);
    expect(s.bodies[r2]!.mass).toBe(450);
    advance(s, 601);
    expect(s.bodies[r1]!.scaleMass).toBe(600);
    expect(s.bodies[r2]!.mass).toBe(300);
  });

  it('a principle not built does nothing', () => {
    const s = testState();
    const before = JSON.stringify(s.bodies);
    expect(land(s, landing(IDS.rats[0]!, 'phase', 3))).toBeNull();
    expect(land(s, landing(IDS.rats[0]!, 'growth', 0))).toBeNull();
    expect(JSON.stringify(s.bodies)).toBe(before);
  });
});
