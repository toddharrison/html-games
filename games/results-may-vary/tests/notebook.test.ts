// The notebook (SPEC 11.3–11.5): the ink rule on hand-built tallies, which trials count, what is written and what
// isn't, and the modifiers' signs. On the hand-built state; time runs through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { HOOK } from '../src/content/hook.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS } from '../src/content/looks.ts';
import type { ModifierId } from '../src/content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import type { SignId } from '../src/content/signs.ts';
import { boxOf } from '../src/sim/body.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { chamberRoom } from '../src/sim/hook/stations.ts';
import { rollSpread } from '../src/sim/hook/effect.ts';
import { meet, tickHook } from '../src/sim/hook/index.ts';
import { inkedAs, loneUninked, pageOf, sayLine, tally } from '../src/sim/hook/notebook.ts';
import { emptyHook, emptyKnown } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { IDS, testState } from './helpers.ts';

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

const core = (s: GameState, p: PrincipleId) => s.laws.cores.find((c) => c.principle === p)!.look;
const mod = (s: GameState, m: ModifierId) => s.laws.mods.find((x) => x.modifier === m)!.look;

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

function spreadNext(s: GameState, want: number): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`spread-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === want) {
      s.rng.trials = r;
      return;
    }
  }
}

/** A device of these kinds in the mount (the last one out), its flaw never showing; the scientist at the console. */
function mount(s: GameState, coreKind: string, mods: string[] = []): number {
  const c = s.hook.chamber;
  if (c.device !== null) s.hook.devices.find((d) => d.n === c.device)!.where = 'broken';
  const n = s.hook.devices.length + 1;
  s.hook.devices.push({ n, core: coreKind, mods, charges: 99, where: 'mount', at: null, dial: 1 });
  s.known.devices.push({ n, parts: [coreKind, ...mods], trials: [], flaws: [] });
  s.laws.flaws.push({ device: n, flaw: 'misfire', odds: 1_000_000_000 });
  c.device = n;
  s.scientist.at = IDS.fixture.console;
  return n;
}

/** A trial on a subject at a dose, with this spread; the subject loaded first if need be. The line, said. */
function trial(s: GameState, subject: number, dose: 1 | 2 | 3, spread = 0): string {
  const c = s.hook.chamber;
  if (c.subject !== subject) {
    if (c.subject !== null) applyCommand(s, { c: 'release' });
    expect(applyCommand(s, { c: 'load', body: subject })).toBe(true);
    advance(s, HOOK.loadTicks);
  }
  if (c.dose !== dose) applyCommand(s, { c: 'dose', n: dose });
  spreadNext(s, spread);
  expect(applyCommand(s, { c: 'trial' })).toBe(true);
  advance(s, HOOK.trialTicks);
  const lines = s.known.lines.filter((l) => l.trial === s.hook.trials.length && l.phrases[0]!.key === 'hook.line.head');
  return sayLine(lines[0]!);
}

const tallies = (s: GameState, kind: string) => pageOf(s.known, kind)!.tallies;

describe('the ink rule (SPEC 11.5), on hand-built tallies', () => {
  function page() {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'invert']);
    return { s, kind: core(s, 'growth') };
  }
  const see = (s: GameState, kind: string, sign: SignId | null, species: 'rat' | 'boar', times = 1) => {
    for (let i = 0; i < times; i++) tally(s, kind, sign, species);
  };

  it('three sightings on one kind of subject do not ink', () => {
    const { s, kind } = page();
    see(s, kind, 'larger', 'rat', 5);
    expect(inkedAs(s.known, kind)).toBeNull();
  });

  it('three sightings on two kinds do, with the principle the sign belongs to', () => {
    const { s, kind } = page();
    see(s, kind, 'larger', 'rat', 2);
    expect(inkedAs(s.known, kind)).toBeNull();
    s.tick = 77;
    see(s, kind, 'larger', 'boar');
    expect(pageOf(s.known, kind)!.ink).toEqual({ as: 'growth', sign: 'larger', tick: 77 });
  });

  it('two sightings, even on two kinds, do not', () => {
    const { s, kind } = page();
    see(s, kind, 'larger', 'rat');
    see(s, kind, 'larger', 'boar');
    expect(inkedAs(s.known, kind)).toBeNull();
  });

  it('"no effect seen" counts for nothing', () => {
    const { s, kind } = page();
    see(s, kind, null, 'rat', 4);
    see(s, kind, null, 'boar', 4);
    see(s, kind, 'larger', 'rat', 2);
    expect(inkedAs(s.known, kind)).toBeNull();
    expect(tallies(s, kind)).toEqual([
      { sign: null, species: 'rat', n: 4 },
      { sign: null, species: 'boar', n: 4 },
      { sign: 'larger', species: 'rat', n: 2 },
    ]);
  });

  it('ink is never undone', () => {
    const { s, kind } = page();
    see(s, kind, 'larger', 'rat', 2);
    see(s, kind, 'larger', 'boar');
    const ink = pageOf(s.known, kind)!.ink;
    see(s, kind, 'smaller', 'rat', 3);
    see(s, kind, 'smaller', 'boar', 3);
    see(s, kind, null, 'boar', 3);
    expect(pageOf(s.known, kind)!.ink).toEqual(ink);
  });

  it('a modifier inks with the modifier its sign belongs to', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'invert']);
    const kind = mod(s, 'invert');
    see(s, kind, 'opposite', 'rat', 2);
    see(s, kind, 'opposite', 'boar');
    expect(inkedAs(s.known, kind)).toBe('invert');
  });
});

describe('which trials count (SPEC 11.5)', () => {
  it('a trial with two uninked parts counts for neither', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'invert']);
    const [g, a] = [core(s, 'growth'), mod(s, 'amplify')];
    expect(loneUninked(s.known, [g, a])).toBeNull();
    expect(loneUninked(s.known, [g, a, a])).toBeNull();
    mount(s, g, [a]);
    for (const rat of IDS.rats.slice(0, 3)) trial(s, rat, 3);
    trial(s, IDS.boar, 1);
    expect(s.hook.trials.every((t) => t.lone === null)).toBe(true);
    expect(tallies(s, g)).toEqual([]);
    expect(tallies(s, a)).toEqual([]);
    expect(s.known.devices.at(-1)!.trials).toEqual([1, 2, 3, 4]);
  });

  it('a bare core is its own one unknown; two of one unknown modifier are one unknown', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'invert']);
    const [g, a] = [core(s, 'growth'), mod(s, 'amplify')];
    expect(loneUninked(s.known, [g])).toBe(g);
    pageOf(s.known, g)!.ink = { as: 'growth', sign: 'larger', tick: 0 };
    expect(loneUninked(s.known, [g, a, a])).toBe(a);
    expect(loneUninked(s.known, [g])).toBeNull();
  });

  it('a bare core inks from three trials on a rat and the boar, and steps are written once it is', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'invert']);
    const g = core(s, 'growth');
    mount(s, g);
    expect(trial(s, IDS.rats[0]!, 3)).toBe('Trial 1. Rat 1. Device 1, dose 3. Mass 300 g → 750 g; larger.');
    expect(trial(s, IDS.rats[1]!, 3)).toBe('Trial 2. Rat 2. Device 1, dose 3. Mass 300 g → 750 g; larger.');
    expect(inkedAs(s.known, g)).toBeNull();
    expect(trial(s, IDS.boar, 1)).toBe('Trial 3. Subject 1 (boar). Device 1, dose 1. Mass 100 kg → 150 kg; larger.');
    expect(inkedAs(s.known, g)).toBe('growth');
    expect(tallies(s, g)).toEqual([
      { sign: 'larger', species: 'rat', n: 2 },
      { sign: 'larger', species: 'boar', n: 1 },
    ]);
    // Inked now: the scale's reading carries its steps. 150 kg is over 100 kg, so dose 2 is 1 step.
    expect(trial(s, IDS.boar, 2)).toBe('Trial 4. Subject 1 (boar). Device 1, dose 2. Mass 150 kg → 225 kg; larger. 1 step.');
  });
});

describe('what is written (SPEC 11.3)', () => {
  it('no sign is written that the eye or the scale could not read', () => {
    const s = testState();
    deal(s, ['haste', 'lighten', 'enrage'], ['amplify', 'invert']);
    const h = core(s, 'haste');
    mount(s, h);
    // Haste at 1 step: the rat is quicker, but the eye sees it only at 3 steps, and the scale not at all.
    expect(trial(s, IDS.rats[0]!, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. No effect seen.');
    expect(s.bodies[IDS.rats[0]!]!.speed).toBe(6);
    expect(trial(s, IDS.rats[1]!, 3)).toBe('Trial 2. Rat 2. Device 1, dose 3. It moved faster.');
    expect(tallies(s, h)).toEqual([
      { sign: null, species: 'rat', n: 1 },
      { sign: 'faster', species: 'rat', n: 1 },
    ]);
    // Lighten: the eye never sees it; the scale does, and the size is unchanged.
    mount(s, core(s, 'lighten'));
    expect(trial(s, IDS.rats[2]!, 1)).toBe('Trial 3. Rat 3. Device 2, dose 1. Mass 300 g → 150 g; the same size.');
    expect(s.bodies[IDS.rats[2]!]!.mass).toBe(300);
    // Enrage on a rat (wits 1) loses a step: dose 2 is 1 step, which the eye can't see; dose 3 is 2, which it can.
    mount(s, core(s, 'enrage'));
    expect(trial(s, IDS.rats[3]!, 2)).toBe('Trial 4. Rat 4. Device 3, dose 2. No effect seen.');
    expect(trial(s, IDS.rats[4]!, 3)).toBe('Trial 5. Rat 5. Device 3, dose 3. It became agitated.');
  });
});

describe("the modifiers' signs (SPEC 11.3): what the inked parts don't predict", () => {
  function inkedCore(cores: PrincipleId[], mods: ModifierId[]) {
    const s = testState();
    deal(s, cores, mods);
    for (const c of s.laws.cores) pageOf(s.known, c.look)!.ink = { as: c.principle, sign: 'larger', tick: 0 };
    return s;
  }

  it('invert: the core’s opposite sign', () => {
    const s = inkedCore(['growth'], ['invert', 'amplify']);
    const i = mod(s, 'invert');
    mount(s, core(s, 'growth'), [i]);
    expect(trial(s, IDS.rats[0]!, 2)).toBe('Trial 1. Rat 1. Device 1, dose 2. Mass 300 g → 150 g; smaller. 2 steps.');
    trial(s, IDS.rats[1]!, 2);
    trial(s, IDS.boar, 1);
    expect(tallies(s, i)).toEqual([
      { sign: 'opposite', species: 'rat', n: 2 },
      { sign: 'opposite', species: 'boar', n: 1 },
    ]);
    expect(inkedAs(s.known, i)).toBe('invert');
  });

  it('amplify: two steps or more stronger than predicted, where the scale reads; spread alone never passes for it', () => {
    const s = inkedCore(['growth'], ['invert', 'amplify']);
    const a = mod(s, 'amplify');
    mount(s, core(s, 'growth'), [a]);
    trial(s, IDS.rats[0]!, 1, -1); // predicted 1, landed 2: one step is spread's, not a sign
    expect(tallies(s, a)).toEqual([{ sign: null, species: 'rat', n: 1 }]);
    trial(s, IDS.rats[1]!, 1); // predicted 1, landed 3
    expect(tallies(s, a)).toContainEqual({ sign: 'stronger', species: 'rat', n: 1 });
  });

  it('delay: nothing at first, then landed an hour later, seen with the subject kept in and watched', () => {
    const s = inkedCore(['growth'], ['invert', 'delay']);
    const d = mod(s, 'delay');
    mount(s, core(s, 'growth'), [d]);
    expect(trial(s, IDS.rats[0]!, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. No effect seen.');
    advance(s, HOOK.delayTicks);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. Mass 300 g → 450 g; larger. 1 step.');
    expect(tallies(s, d)).toEqual([
      { sign: null, species: 'rat', n: 1 },
      { sign: 'late', species: 'rat', n: 1 },
    ]);
    // Walked away from the console: the next one lands unseen.
    trial(s, IDS.rats[1]!, 1);
    s.scientist.at = null;
    advance(s, HOOK.delayTicks);
    expect(s.bodies[IDS.rats[1]!]!.mass).toBe(450);
    expect(tallies(s, d)).toContainEqual({ sign: null, species: 'rat', n: 2 });
    expect(tallies(s, d).find((t) => t.sign === 'late')!.n).toBe(1);
  });

  it('kin: others of its kind nearby changed too (the rack’s rats)', () => {
    const s = inkedCore(['growth'], ['invert', 'kin']);
    const k = mod(s, 'kin');
    mount(s, core(s, 'growth'), [k]);
    expect(trial(s, IDS.rats[0]!, 3)).toBe('Trial 1. Rat 1. Device 1, dose 3. Mass 300 g → 750 g; larger. 3 steps. 5 others of its kind nearby changed too: larger.');
    expect(s.bodies[IDS.rats[1]!]!.mass).toBe(600);
    expect(s.bodies[IDS.boar]!.mass).toBe(100_000);
    expect(tallies(s, k)).toEqual([{ sign: 'kinToo', species: 'rat', n: 1 }]);
  });

  it('fade: a lasting effect seen to wear off', () => {
    const s = inkedCore(['growth'], ['invert', 'fade']);
    const f = mod(s, 'fade');
    mount(s, core(s, 'growth'), [f]);
    trial(s, IDS.rats[0]!, 1);
    advance(s, 600);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. Mass 450 g → 300 g. The effect wore off.');
    expect(tallies(s, f)).toContainEqual({ sign: 'woreOff', species: 'rat', n: 1 });
  });

  it('an amplify on a core only the eye reads is never taken for fix', () => {
    for (const spread of [0, 1]) {
      const s = inkedCore(['set'], ['invert', 'amplify']);
      const a = mod(s, 'amplify');
      mount(s, core(s, 'set'), [a]);
      expect(trial(s, IDS.rats[0]!, 1, spread)).toBe('Trial 1. Rat 1. Device 1, dose 1. It was held fast where it stood.');
      advance(s, HOOK.keepTicks);
      expect(tallies(s, a).filter((t) => t.sign === 'stayed')).toEqual([]);
    }
  });

  it('fix on a core only the eye reads is still seen, once the wait is past what an amplify could give', () => {
    const s = inkedCore(['set'], ['invert', 'fix']);
    const x = mod(s, 'fix');
    mount(s, core(s, 'set'), [x]);
    trial(s, IDS.rats[0]!, 1);
    advance(s, 3 * PRINCIPLES.set.stepTicks); // an amplified set would still hold here: nothing is written yet
    expect(tallies(s, x).filter((t) => t.sign === 'stayed')).toEqual([]);
    advance(s, PRINCIPLES.set.stepTicks + 1);
    expect(tallies(s, x)).toContainEqual({ sign: 'stayed', species: 'rat', n: 1 });
  });

  it('a subject grown to the chamber’s whole width stands clear of its walls', () => {
    const s = inkedCore(['growth'], ['invert', 'amplify']);
    mount(s, core(s, 'growth'));
    expect(applyCommand(s, { c: 'load', body: IDS.boar })).toBe(true);
    advance(s, HOOK.loadTicks);
    const b = s.bodies[IDS.boar]!;
    b.x += 400; // it has paced off the middle
    trial(s, IDS.boar, 3);
    expect(b.mass).toBe(250_000);
    expect(b.place).toBe('chamber');
    const room = chamberRoom(s)!;
    const w = boxOf(b.species, b.mass).w;
    expect(b.x - w * 500).toBeGreaterThanOrEqual(room.x * 1000);
    expect(b.x + w * 500).toBeLessThanOrEqual((room.x + room.w) * 1000);
  });

  it('fix: a passing effect seen to stay past its time', () => {
    const s = inkedCore(['weigh'], ['invert', 'fix']);
    const x = mod(s, 'fix');
    mount(s, core(s, 'weigh'), [x]);
    expect(trial(s, IDS.rats[0]!, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 600 g; the same size. 1 step.');
    advance(s, 600);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. The effect had not worn off.');
    expect(tallies(s, x)).toContainEqual({ sign: 'stayed', species: 'rat', n: 1 });
  });
});
