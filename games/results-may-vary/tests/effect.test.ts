// How a device works (SPEC 10.7, 10.9), on whole numbers: SPEC 10.7's worked example for what is built,
// growth and shrink undoing each other less rounding, spread never more than a step, passing effects undone
// exactly, lasting ones stacking. On the hand-built state; time runs through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { OUTSIDE, mountsOf, type ConduitId, type OutsideId, type QualityId, type Side, type Turn } from '../src/content/bench.ts';
import { HOOK } from '../src/content/hook.ts';
import { isCoreLook } from '../src/content/looks.ts';
import { PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import { grown, land, rawSteps, rollSpread, shrunk, stepsOn, targetLoses } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { pairingKey, sayLine } from '../src/sim/hook/notebook.ts';
import { actOf } from '../src/sim/hook/trial.ts';
import type { Build, Device } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { IDS, LOWER, UPPER, testState, madeDevice, handDeal, heldPack, plainPiece } from './helpers.ts';

const RAT = { mass: 300, wits: 1 };
const SPECIMEN_9 = { mass: 310_000, wits: 3 };

/**
 * `handDeal`, with the plain ray's one fed inlet (galvanic current) raising the reach: nothing these tests look at
 * shows it, so their numbers are the core's and its modifiers' own. What a feed does is tests/effect.test.ts's.
 */
const deal: typeof handDeal = (s, cores, mods) => {
  handDeal(s, cores, mods);
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = 'reach';
};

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
  madeDevice(s, { n, core, mods, where: 'mount', at: null, dial: 1 })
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
  it('Device 12, a shrink core: on a 300 g rat at dose 2, 150 g; 200 g a step weaker, 120 g a step stronger', () => {
    const p = 'shrink';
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
      deal(s, ['shrink', 'heat'], ['amplify']);
      ready(s, 12, s.laws.cores[0]!.look, [], IDS.rats[0]!, 2);
      trial(s, spread);
      expect(s.bodies[IDS.rats[0]!]!.mass).toBe(grams);
      expect(s.bodies[IDS.rats[0]!]!.scaleMass).toBe(grams);
      expect(sayLine(s.known.lines[0]!)).toBe(`Trial 1. Rat 1. Device 12, dose 2. Mass 300 g → ${grams} g; smaller.`);
    });
  }

  it('fired in the chamber on a 310 kg subject: 206 kg', () => {
    const s = testState();
    deal(s, ['shrink', 'heat'], ['amplify']);
    s.bodies[IDS.boar]!.mass = 310_000;
    s.bodies[IDS.boar]!.scaleMass = 310_000;
    ready(s, 12, s.laws.cores[0]!.look, [], IDS.boar, 2);
    trial(s, 0);
    expect(sayLine(s.known.lines[0]!)).toBe('Trial 1. Subject 1 (boar). Device 12, dose 2. Mass 310 kg → 206 kg; smaller.');
  });
});

describe('the steps (SPEC 10.7)', () => {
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

// --- A device as it was built (SPEC 10.1, 10.6, 10.7): every device below is built by the `build` command. ---------

/** What `rig` builds: one core or two, in a ray's case. */
interface Rig {
  cores: string[];
  /** Two cores: the first's charge drives the second, the two meet at one barrel, or each has a barrel of its own. */
  how?: 'drive' | 'join' | 'apart';
  /** Galvanic inlets fed on the first core: one (the battery pack), or two (the grip's current led round to it too). */
  inlets?: 1 | 2;
  /** Modifier kinds in a row after the first core (in a join, after the two charges meet). */
  mods?: string[];
  /** One core's ends: the first on the front, a second underneath, off a tee. */
  ends?: ('barrel' | 'dish')[];
  /** Driven, with the second core fed too (by the grip, under it). */
  bothFed?: boolean;
}

/**
 * A device built at the bench by the `build` command, of new plain pieces (a core's has a second galvanic inlet,
 * south), and taken up; its flaw never shows. The first core is at the back of the middle row, fed by a battery pack
 * on the back wall; the row runs on to the front. A second core is in the bottom row: under the row's elbow
 * (driven), feeding a tee in it (joined), or at the front with a barrel of its own (apart), the last two fed by the
 * grip beneath them (its cell charged with the build).
 */
function rig(s: GameState, r: Rig): Device {
  const m = mountsOf('ray');
  const placed: Build['placed'] = [];
  const laid: Build['laid'] = [];
  const fitted: Build['fitted'] = [];
  const place = (kind: string, x: number, y: number) => {
    const p = plainPiece(s.hook.pieces.length + 1, kind, isCoreLook(kind));
    if (isCoreLook(kind)) p.fittings.push({ x: 0, y: 0, side: 'S', type: 'galvanic', dir: 'in' });
    s.hook.pieces.push(p);
    placed.push({ piece: p.id, x, y, r: 0 });
  };
  const lay = (conduit: ConduitId, x: number, y: number, turn: Turn = 0) => laid.push({ conduit, x, y, r: turn });
  const fit = (thing: OutsideId, side: Side, x: number, y: number) => fitted.push({ mount: m.findIndex((q) => q.side === side && q.x === x && q.y === y), thing });
  const ends = r.ends ?? ['barrel'];
  const [a, b] = r.cores;
  fit('pack', 'W', 0, 1);
  fitted.at(-1)!.source = heldPack(s);
  fit('trigger', 'S', 3, 2);
  place(a!, 0, 1);
  let x = 1;
  if (r.how === 'join') {
    lay('straight', 1, 1);
    lay('tee', 2, 1);
    place(b!, 1, 2);
    lay('elbow', 2, 2, 1);
    x = 3;
  }
  for (const k of r.mods ?? []) place(k, x++, 1);
  if (r.how === 'drive') {
    lay('elbow', x, 1);
    place(b!, x, 2);
    for (let i = x + 1; i < 7; i++) lay('straight', i, 2);
    fit('barrel', 'E', 6, 2);
  } else {
    for (; x < 7; x++) lay(ends.length > 1 && x === 5 ? 'tee' : 'straight', x, 1);
    fit(ends[0]!, 'E', 6, 1);
  }
  if (r.how === 'apart') {
    place(b!, 5, 2);
    lay('straight', 6, 2);
    fit('barrel', 'E', 6, 2);
  }
  if (ends.length > 1) {
    lay('straight', 5, 2, 1);
    fit(ends[1]!, 'S', 5, 2);
  }
  if (r.inlets === 2) {
    lay('elbow', 1, 2);
    lay('elbow', 0, 2, 2);
  }
  // The grip feeds what is over it: a joined core or a driven one fed too (x 1), a core apart (x 5); else nothing.
  fit('grip', 'S', r.how === 'apart' || (r.how === 'drive' && !r.bothFed) ? 5 : 1, 2);

  s.scientist.at = IDS.fixture.workbench;
  // The grip's cell comes flat: charged at the dynamo with the build.
  expect(applyCommand(s, { c: 'build', build: { case: 'ray', placed, laid, fitted }, fills: [{ grip: true }] })).toBe(true);
  while (s.hook.bench) advance(s, 1);
  for (const f of s.laws.flaws) f.odds = 1_000_000_000;
  const d = s.hook.devices.at(-1)!;
  expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(true);
  return d;
}

/** The measures left in the device's battery pack and in its grip's cell. */
const levels = (s: GameState, d: Device) => [s.hook.sources[d.build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!.level, d.build.fitted.find((f) => f.thing === 'grip')!.level ?? 0];

const core = (s: GameState, p: PrincipleId) => s.laws.cores.find((c) => c.principle === p)!.look;

/** What every core's galvanic inlet raises, in this deal. */
function raises(s: GameState, q: QualityId): void {
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = q;
}

/** The device in hand mounted, this subject loaded, and a trial at this dose with no spread. */
function tried(s: GameState, subject: number, dose: 1 | 2 | 3 = 1): string {
  s.scientist.at = IDS.fixture.console;
  expect(applyCommand(s, { c: 'mount' })).toBe(true);
  advance(s, HOOK.mountTicks);
  expect(applyCommand(s, { c: 'load', body: subject })).toBe(true);
  advance(s, HOOK.loadTicks);
  if (dose !== s.hook.chamber.dose) applyCommand(s, { c: 'dose', n: dose });
  trial(s, 0);
  return sayLine(s.known.lines.at(-1)!);
}

/** The scientist standing with feet in cell (x, row), facing east. */
function stand(s: GameState, x: number, row = LOWER): void {
  const me = s.bodies[0]!;
  me.x = x * 1000 + 500;
  me.y = (row + 1) * 1000;
  me.facing = 1;
  s.scientist.at = null;
}

/** A body put loose on the floor with its feet in cell (x, row). */
function put(s: GameState, id: number, x: number, row = LOWER): void {
  const b = s.bodies[id]!;
  b.place = 'loose';
  b.x = x * 1000 + 500;
  b.y = (row + 1) * 1000;
}

/** A job of the hands with no spread, waited out. */
function hand(s: GameState, cmd: Command): void {
  spreadNext(s, 0);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(true);
  advance(s, s.hook.hand!.need);
}

const RAT_1 = IDS.rats[0]!;
const rat = (s: GameState) => s.bodies[RAT_1]!;

describe('what a fed inlet raises (SPEC 10.7)', () => {
  it('the amount: two steps for each fed inlet', () => {
    for (const [inlets, steps] of [
      [1, 3],
      [2, 5],
    ] as const) {
      const s = testState();
      handDeal(s, ['shrink', 'growth']);
      rig(s, { cores: [core(s, 'shrink')], inlets });
      tried(s, RAT_1, 1);
      expect(rat(s).mass).toBe(shrunk(300, steps));
    }
  });

  it('the amount: on every core in the charge, the one that drives too', () => {
    // Shrink driving growth lands the pairing's lighten: a rat weighs as its mass ÷ (1 + steps).
    for (const [bothFed, grams] of [
      [false, 75],
      [true, 50],
    ] as const) {
      const s = testState();
      handDeal(s, ['shrink', 'growth']);
      rig(s, { cores: [core(s, 'shrink'), core(s, 'growth')], how: 'drive', bothFed });
      tried(s, RAT_1, 1);
      expect(rat(s).scaleMass).toBe(grams);
    }
  });

  it('how long it holds: its volume in hours a step for each fed inlet, and no more than three in all', () => {
    // Lighten holds 2 hours a step. Each inlet is on a line of its own (the pack, the grip's cell), so its volume is the dose.
    for (const [inlets, dose, ticks] of [
      [1, 1, 1 * (600 + 300)],
      [2, 1, 1 * (600 + 600)],
      [1, 2, 2 * (600 + 600)],
      [2, 2, 2 * (600 + 900)], // four hours asked, three given
      [1, 3, 3 * (600 + 900)],
    ] as const) {
      const s = testState();
      handDeal(s, ['lighten', 'growth']);
      raises(s, 'holds');
      rig(s, { cores: [core(s, 'lighten')], inlets });
      tried(s, RAT_1, dose);
      expect(rat(s).scaleMass, `${inlets} inlets, dose ${dose}`).toBe(Math.floor(300 / (1 + dose)));
      advance(s, ticks - 1);
      expect(rat(s).scaleMass, `${inlets} inlets, dose ${dose}`).toBe(Math.floor(300 / (1 + dose)));
      advance(s, 2);
      expect(rat(s).scaleMass, `${inlets} inlets, dose ${dose}`).toBe(300);
    }
    const s = testState();
    handDeal(s, ['lighten', 'growth']);
    raises(s, 'holds');
    const charge = (n: number) => ({ mount: 0, thing: 'barrel' as const, charges: [{ piece: 1, kind: core(s, 'lighten'), feeds: [{ energy: 'galvanic' as const, n, volumes: Array.from({ length: n }, () => 1) }], by: null, mods: [] }] });
    expect([1, 2, 3, 4].map((n) => actOf(s.laws, charge(n), 1).hold)).toEqual([300, 600, 900, 900]);
  });

  it("the reach: a ray's 8 cells, and two more for each fed inlet", () => {
    for (const [inlets, reach] of [
      [0, 8],
      [1, 10],
      [2, 12],
    ] as const) {
      for (const off of [reach, reach + 1]) {
        const s = testState();
        handDeal(s, ['shrink', 'growth']);
        raises(s, inlets === 0 ? 'holds' : 'reach');
        rig(s, { cores: [core(s, 'shrink')], inlets: inlets === 2 ? 2 : 1 });
        stand(s, 3, UPPER);
        put(s, RAT_1, 3 + off, UPPER);
        // A cell may be pointed at as far as a use is seen (12 cells); the beam stops where its reach ends.
        if (off <= HOOK.seeReach) hand(s, { c: 'fire', at: { x: 3 + off, y: UPPER } });
        expect(rat(s).mass, `${inlets} inlets, ${off} cells off`).toBe(off <= reach ? 200 : 300);
      }
    }
  });

  it('whether it lasts: a passing effect does not wear off; with a fade on the way it passes again', () => {
    const s = testState();
    handDeal(s, ['lighten', 'growth'], ['fade']);
    raises(s, 'lasts');
    rig(s, { cores: [core(s, 'lighten')] });
    tried(s, RAT_1, 1);
    expect(s.hook.effects.at(-1)).toMatchObject({ principle: 'lighten', until: null });
    advance(s, 6 * 600 + 1);
    expect(rat(s).scaleMass).toBe(150);

    const t = testState();
    handDeal(t, ['lighten', 'growth'], ['fade']);
    raises(t, 'lasts');
    rig(t, { cores: [core(t, 'lighten')], mods: [t.laws.mods[0]!.look] });
    tried(t, RAT_1, 1);
    advance(t, 601);
    expect(rat(t).scaleMass).toBe(300);
  });
});

describe('two cores in a case (SPEC 10.1, 10.7)', () => {
  /** Shrink and growth dealt, driving giving lighten and joining weigh; the fed inlets raise the reach, which the chamber never shows. */
  function paired(): GameState {
    const s = testState();
    handDeal(s, ['shrink', 'growth'], ['amplify']);
    raises(s, 'reach');
    for (const p of s.laws.pairings) p.principle = p.how === 'drive' ? 'lighten' : 'weigh';
    return s;
  }

  it("a driven core's charge lands the pairing's principle, never either core's own", () => {
    const s = paired();
    const [a, b] = [core(s, 'shrink'), core(s, 'growth')];
    const d = rig(s, { cores: [a, b], how: 'drive' });
    expect(d.ends).toHaveLength(1);
    expect(d.ends[0]!.charges).toMatchObject([{ kind: b, by: { kind: a, by: null } }]);
    expect(tried(s, RAT_1, 2)).toBe('Trial 1. Rat 1. Device 1, dose 2. Mass 300 g → 100 g; the same size.');
    expect(rat(s).mass).toBe(300);
    expect(s.hook.effects.map((e) => e.principle)).toEqual(['lighten']);
    expect(s.hook.trials[0]!.shots.map((x) => x.lone)).toEqual([pairingKey('drive', a, b)]);
  });

  it("two charges joined at one end land the pairing's principle, once", () => {
    const s = paired();
    const [a, b] = [core(s, 'shrink'), core(s, 'growth')];
    const d = rig(s, { cores: [a, b], how: 'join' });
    expect(d.ends).toHaveLength(1);
    expect(d.ends[0]!.charges).toMatchObject([{ kind: a, by: null }, { kind: b, by: null }]);
    expect(tried(s, RAT_1, 2)).toBe('Trial 1. Rat 1. Device 1, dose 2. Mass 300 g → 900 g; the same size.');
    expect(rat(s).mass).toBe(300);
    expect(s.hook.effects.map((e) => e.principle)).toEqual(['weigh']);
    expect(s.hook.trials[0]!.shots.map((x) => x.lone)).toEqual([pairingKey('join', a, b)]);
  });

  it('a modifier on the way of either charge acts on the end: between the cores, and after the join', () => {
    const s = paired();
    const amp = s.laws.mods[0]!.look;
    rig(s, { cores: [core(s, 'shrink'), core(s, 'growth')], how: 'drive', mods: [amp] });
    tried(s, RAT_1, 1);
    expect(rat(s).scaleMass).toBe(75); // lighten at 1 + 2 steps

    const t = paired();
    rig(t, { cores: [core(t, 'shrink'), core(t, 'growth')], how: 'join', mods: [t.laws.mods[0]!.look] });
    tried(t, RAT_1, 1);
    // Both charges pass the one amplify: it counts for each, 1 + 2 + 2 steps of weigh.
    expect(rat(t).scaleMass).toBe(1800);
  });

  it('two ends, two charges: each lands its own, the dose drawn once for each core', () => {
    const s = testState();
    handDeal(s, ['shrink', 'lighten']);
    raises(s, 'reach');
    const d = rig(s, { cores: [core(s, 'shrink'), core(s, 'lighten')], how: 'apart' });
    expect(d.ends.map((e) => e.charges.map((c) => c.kind))).toEqual([[core(s, 'shrink')], [core(s, 'lighten')]]);
    tried(s, RAT_1, 2);
    // Shrink at 2 steps (300 → 150 g), and lighten at 2 steps on that (weighing as 50 g).
    expect(rat(s).mass).toBe(150);
    expect(rat(s).scaleMass).toBe(50);
    // One use: two measures from the pack for the one core, two from the grip's cell for the other.
    expect(levels(s, d)).toEqual([OUTSIDE.pack.holds - 2, OUTSIDE.grip.holds - 2]);
    expect(s.hook.trials).toHaveLength(1);
    expect(s.hook.trials[0]!.shots).toHaveLength(2);
  });
});

describe('every barrel fires (SPEC 10.6)', () => {
  it('two barrels on one charge: two landings of their own, in the chamber and along the aimed line, the dose drawn once', () => {
    const s = testState();
    handDeal(s, ['shrink', 'growth']);
    raises(s, 'reach');
    const d = rig(s, { cores: [core(s, 'shrink')], ends: ['barrel', 'barrel'] });
    expect(d.ends).toHaveLength(2);
    stand(s, 5);
    put(s, RAT_1, 9);
    put(s, IDS.rats[1]!, 11);
    hand(s, { c: 'fire', at: { x: 9, y: LOWER } });
    // Two landings of 1 step on the first body on the line (300 → 200 → 133 g), not one of 2 (150 g); none beyond it.
    expect(rat(s).mass).toBe(133);
    expect(s.bodies[IDS.rats[1]!]!.mass).toBe(300);
    expect(levels(s, d)[0]).toBe(OUTSIDE.pack.holds - 1);
    expect(s.hook.trials[0]!.shots).toHaveLength(2);

    expect(tried(s, IDS.rats[2]!, 2)).toBe('Trial 2. Rat 3. Device 1, dose 2. Mass 300 g → 150 g; smaller. Mass 150 g → 75 g; smaller.');
    expect(levels(s, d)[0]).toBe(OUTSIDE.pack.holds - 3);
  });
});
