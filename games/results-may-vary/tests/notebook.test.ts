// The notebook (SPEC 11.3–11.5): the ink rule on hand-built tallies, which trials count, what is written and what
// isn't, and the modifiers' signs. On the hand-built state; time runs through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { OUTSIDE, mountsOf, type ConduitId, type OutsideId, type QualityId, type Side, type Turn } from '../src/content/bench.ts';
import { HOOK } from '../src/content/hook.ts';
import { isCoreLook } from '../src/content/looks.ts';
import type { ModifierId } from '../src/content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import type { SignId } from '../src/content/signs.ts';
import { boxOf } from '../src/sim/body.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { chamberRoom } from '../src/sim/hook/stations.ts';
import { rollSpread } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { feedKey, inkedAs, loneUninked, pageOf, pairingKey, sayLine, tally } from '../src/sim/hook/notebook.ts';
import type { Build, Device } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { IDS, UPPER, testState, madeDevice, handDeal, heldPack, plainPiece } from './helpers.ts';

/**
 * `handDeal`, with the plain ray's one fed inlet (galvanic current) raising the reach: nothing these tests look at
 * shows it, so their numbers are the core's and its modifiers' own. What a feed does is tests/effect.test.ts's.
 */
const deal: typeof handDeal = (s, cores, mods) => {
  handDeal(s, cores, mods);
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = 'reach';
};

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
  madeDevice(s, { n, core: coreKind, mods, where: 'mount', at: null, dial: 1 })
  s.known.devices.push({ n, parts: [coreKind, ...mods], trials: [], flaws: [] });
  s.laws.flaws.push({ device: n, flaw: 'misfire', odds: 1_000_000_000 });
  c.device = n;
  s.scientist.at = IDS.fixture.console;
  return n;
}

/**
 * A trial on a subject at a dose, with this spread; the subject loaded first if need be. The line, said. The mounted
 * device's battery pack is topped up first (a test's shortcut), so every inlet's volume here is the dose: what a short
 * source does is tests/draw.test.ts's.
 */
function trial(s: GameState, subject: number, dose: 1 | 2 | 3, spread = 0): string {
  const c = s.hook.chamber;
  for (const x of s.hook.sources) if (x.device === c.device && x.thing === 'pack') x.level = OUTSIDE.pack.holds;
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

/** A deal with every core's page inked, and the page of the plain ray's one feed: a modifier is then a device's one unknown. */
function inkedCore(cores: PrincipleId[], mods: ModifierId[]) {
  const s = testState();
  deal(s, cores, mods);
  for (const c of s.laws.cores) {
    pageOf(s.known, c.look)!.ink = { as: c.principle, sign: 'larger', tick: 0 };
    s.known.kinds.push({ kind: feedKey(c.look, 'galvanic'), role: 'feed', hum: null, smell: '', met: 0, tallies: [], ink: { as: 'reach', sign: 'beyondReach', tick: 0 } });
  }
  return s;
}

describe('the ink rule (SPEC 11.5), on hand-built tallies', () => {
  function page() {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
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
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    const kind = mod(s, 'damp');
    see(s, kind, 'weaker', 'rat', 2);
    see(s, kind, 'weaker', 'boar');
    expect(inkedAs(s.known, kind)).toBe('damp');
  });
});

describe('which trials count (SPEC 11.5)', () => {
  it('a core counts in any trial of its charge, whatever else is uninked; a modifier with an uninked core counts for nothing', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    const [g, a] = [core(s, 'growth'), mod(s, 'amplify')];
    expect(loneUninked(s.known, [g, a])).toBeNull();
    expect(loneUninked(s.known, [g, a, a])).toBeNull();
    mount(s, g, [a]);
    for (const rat of IDS.rats.slice(0, 2)) trial(s, rat, 3);
    expect(s.hook.trials.every((t) => t.shots[0]!.lone === g)).toBe(true);
    expect(tallies(s, g)).toEqual([{ sign: 'larger', species: 'rat', n: 2 }]);
    trial(s, IDS.boar, 1);
    expect(inkedAs(s.known, g)).toBe('growth');
    expect(tallies(s, a)).toEqual([]);
    expect(s.known.devices.at(-1)!.trials).toEqual([1, 2, 3]);
  });

  it('a trial with two uninked modifiers counts for neither', () => {
    const s = inkedCore(['growth'], ['amplify', 'damp']);
    const [a, d] = [mod(s, 'amplify'), mod(s, 'damp')];
    mount(s, core(s, 'growth'), [a, d]);
    for (const rat of IDS.rats.slice(0, 3)) trial(s, rat, 3);
    trial(s, IDS.boar, 1);
    expect(s.hook.trials.every((t) => t.shots[0]!.lone === null && !t.signed)).toBe(true);
    expect(tallies(s, a)).toEqual([]);
    expect(tallies(s, d)).toEqual([]);
  });

  it('a bare core is its own one unknown; two of one unknown modifier are one unknown', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    const [g, a] = [core(s, 'growth'), mod(s, 'amplify')];
    expect(loneUninked(s.known, [g])).toBe(g);
    pageOf(s.known, g)!.ink = { as: 'growth', sign: 'larger', tick: 0 };
    expect(loneUninked(s.known, [g, a, a])).toBe(a);
    expect(loneUninked(s.known, [g])).toBeNull();
  });

  it('a bare core inks from three trials on a rat and the boar, and steps are written once it is', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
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
    deal(s, ['haste', 'lighten', 'enrage'], ['amplify', 'damp']);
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
  it('damp: two steps or more weaker than predicted, where the scale reads', () => {
    const s = inkedCore(['growth'], ['amplify', 'damp']);
    const d = mod(s, 'damp');
    mount(s, core(s, 'growth'), [d]);
    expect(trial(s, IDS.rats[0]!, 3)).toBe('Trial 1. Rat 1. Device 1, dose 3. Mass 300 g → 450 g; larger. 1 step.');
    trial(s, IDS.rats[1]!, 3);
    trial(s, IDS.boar, 3);
    expect(tallies(s, d)).toEqual([
      { sign: 'weaker', species: 'rat', n: 2 },
      { sign: 'weaker', species: 'boar', n: 1 },
    ]);
    expect(inkedAs(s.known, d)).toBe('damp');
  });

  it('amplify: two steps or more stronger than predicted, where the scale reads; spread alone never passes for it', () => {
    const s = inkedCore(['growth'], ['damp', 'amplify']);
    const a = mod(s, 'amplify');
    mount(s, core(s, 'growth'), [a]);
    trial(s, IDS.rats[0]!, 1, -1); // predicted 1, landed 2: one step is spread's, not a sign
    expect(tallies(s, a)).toEqual([{ sign: null, species: 'rat', n: 1 }]);
    trial(s, IDS.rats[1]!, 1); // predicted 1, landed 3
    expect(tallies(s, a)).toContainEqual({ sign: 'stronger', species: 'rat', n: 1 });
  });

  it('delay: nothing at first, then landed an hour later, seen with the subject kept in and watched', () => {
    const s = inkedCore(['growth'], ['damp', 'delay']);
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
    const s = inkedCore(['growth'], ['damp', 'kin']);
    const k = mod(s, 'kin');
    mount(s, core(s, 'growth'), [k]);
    expect(trial(s, IDS.rats[0]!, 3)).toBe('Trial 1. Rat 1. Device 1, dose 3. Mass 300 g → 750 g; larger. 3 steps. 5 others of its kind nearby changed too: larger.');
    expect(s.bodies[IDS.rats[1]!]!.mass).toBe(600);
    expect(s.bodies[IDS.boar]!.mass).toBe(100_000);
    expect(tallies(s, k)).toEqual([{ sign: 'kinToo', species: 'rat', n: 1 }]);
  });

  it('fade: a lasting effect seen to wear off', () => {
    const s = inkedCore(['growth'], ['damp', 'fade']);
    const f = mod(s, 'fade');
    mount(s, core(s, 'growth'), [f]);
    trial(s, IDS.rats[0]!, 1);
    advance(s, 600);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. Mass 450 g → 300 g. The effect wore off.');
    expect(tallies(s, f)).toContainEqual({ sign: 'woreOff', species: 'rat', n: 1 });
  });

  it('an amplify on a core only the eye reads is never taken for fix', () => {
    for (const spread of [0, 1]) {
      const s = inkedCore(['set'], ['damp', 'amplify']);
      const a = mod(s, 'amplify');
      mount(s, core(s, 'set'), [a]);
      expect(trial(s, IDS.rats[0]!, 1, spread)).toBe('Trial 1. Rat 1. Device 1, dose 1. It was held fast where it stood.');
      advance(s, HOOK.keepTicks);
      expect(tallies(s, a).filter((t) => t.sign === 'stayed')).toEqual([]);
    }
  });

  it('fix on a core only the eye reads is still seen, once the wait is past what an amplify could give', () => {
    const s = inkedCore(['set'], ['damp', 'fix']);
    const x = mod(s, 'fix');
    mount(s, core(s, 'set'), [x]);
    trial(s, IDS.rats[0]!, 1);
    advance(s, 3 * PRINCIPLES.set.stepTicks); // an amplified set would still hold here: nothing is written yet
    expect(tallies(s, x).filter((t) => t.sign === 'stayed')).toEqual([]);
    advance(s, PRINCIPLES.set.stepTicks + 1);
    expect(tallies(s, x)).toContainEqual({ sign: 'stayed', species: 'rat', n: 1 });
  });

  it('a subject grown to the chamber’s whole width stands clear of its walls', () => {
    const s = inkedCore(['growth'], ['damp', 'amplify']);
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
    const s = inkedCore(['weigh'], ['damp', 'fix']);
    const x = mod(s, 'fix');
    mount(s, core(s, 'weigh'), [x]);
    expect(trial(s, IDS.rats[0]!, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 600 g; the same size. 1 step.');
    advance(s, 600);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. The effect had not worn off.');
    expect(tallies(s, x)).toContainEqual({ sign: 'stayed', species: 'rat', n: 1 });
  });
});

// --- A device as it was built (SPEC 11.5): every device below is built by the `build` command. ---------------------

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

/** A device built (`rig`) and put in the mount, the scientist at the console. */
function mounted(s: GameState, r: Rig): Device {
  const d = rig(s, r);
  s.scientist.at = IDS.fixture.console;
  expect(applyCommand(s, { c: 'mount' })).toBe(true);
  advance(s, HOOK.mountTicks);
  return d;
}

/** What every core's galvanic inlet raises, in this deal. */
function raises(s: GameState, q: QualityId): void {
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = q;
}

/** A page inked by hand, as if established before. */
function inked(s: GameState, key: string, as: PrincipleId | ModifierId | QualityId): void {
  pageOf(s.known, key)!.ink = { as, sign: 'larger', tick: 0 };
}

/** The scientist standing with feet in cell (x, row), facing east; a body put loose with its feet in one. */
function stand(s: GameState, x: number, row: number): void {
  const me = s.bodies[0]!;
  me.x = x * 1000 + 500;
  me.y = (row + 1) * 1000;
  me.facing = 1;
  s.scientist.at = null;
}
function put(s: GameState, id: number, x: number, row: number): void {
  const b = s.bodies[id]!;
  b.place = 'loose';
  b.x = x * 1000 + 500;
  b.y = (row + 1) * 1000;
}

/** A job of the hands with no spread, waited out; the last line written. */
function hand(s: GameState, cmd: Command): string {
  spreadNext(s, 0);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(true);
  advance(s, s.hook.hand!.need);
  return sayLine(s.known.lines.at(-1)!);
}

const [RAT_1, RAT_2, RAT_3] = IDS.rats;
const signsOn = (s: GameState, key: string) => tallies(s, key).filter((t) => t.sign !== null);

describe('a principle inks from any trial of its charge (SPEC 11.5)', () => {
  it('a core, whatever feeds and modifiers the device has; they tally nothing while two of them are uninked', () => {
    const s = testState();
    handDeal(s, ['shrink', 'growth'], ['amplify']);
    const [k, amp] = [core(s, 'shrink'), mod(s, 'amplify')];
    const feed = feedKey(k, 'galvanic');
    mounted(s, { cores: [k], mods: [amp] });
    trial(s, RAT_1, 1);
    trial(s, RAT_2, 1);
    expect(tallies(s, k)).toEqual([{ sign: 'smaller', species: 'rat', n: 2 }]);
    expect(inkedAs(s.known, k)).toBeNull();
    trial(s, IDS.boar, 1);
    expect(pageOf(s.known, k)!.ink).toMatchObject({ as: 'shrink', sign: 'smaller' });
    // The core inked, the amplify and the fed inlet are two unknowns: a trial counts for neither.
    trial(s, RAT_3, 1);
    expect(s.hook.trials.at(-1)!.shots[0]!.lone).toBeNull();
    expect(tallies(s, amp)).toEqual([]);
    expect(tallies(s, feed)).toEqual([]);
  });

  for (const how of ['drive', 'join'] as const) {
    it(`a pairing (${how}), on its own page: the cores' pages take nothing`, () => {
      const s = testState();
      handDeal(s, ['shrink', 'growth']);
      for (const p of s.laws.pairings) p.principle = p.how === 'drive' ? 'lighten' : 'weigh';
      const [a, b] = [core(s, 'shrink'), core(s, 'growth')];
      const key = pairingKey(how, a, b);
      mounted(s, { cores: [a, b], how });
      expect(pageOf(s.known, key)).toMatchObject({ role: 'pairing', ink: null, tallies: [] });
      trial(s, RAT_1, 1);
      trial(s, RAT_2, 1);
      trial(s, IDS.boar, 1);
      expect(pageOf(s.known, key)!.ink).toMatchObject(how === 'drive' ? { as: 'lighten', sign: 'lighter' } : { as: 'weigh', sign: 'heavier' });
      expect(tallies(s, a)).toEqual([]);
      expect(tallies(s, b)).toEqual([]);
      expect(inkedAs(s.known, a)).toBeNull();
      expect(inkedAs(s.known, b)).toBeNull();
    });
  }

  it('two uninked principles landing on one subject tally on neither; with one inked, the other counts', () => {
    const s = testState();
    handDeal(s, ['shrink', 'lighten']);
    raises(s, 'reach');
    const [a, b] = [core(s, 'shrink'), core(s, 'lighten')];
    mounted(s, { cores: [a, b], how: 'apart' });
    expect(trial(s, RAT_1, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 200 g; smaller. Mass 200 g → 100 g; the same size.');
    expect(s.hook.trials[0]!.shots.map((x) => x.lone)).toEqual([null, null]);
    expect(tallies(s, a)).toEqual([]);
    expect(tallies(s, b)).toEqual([]);
    inked(s, a, 'shrink');
    trial(s, RAT_2, 1);
    expect(s.hook.trials[1]!.shots.map((x) => x.lone)).toEqual([null, b]);
    expect(tallies(s, a)).toEqual([]);
    expect(tallies(s, b)).toEqual([{ sign: 'lighter', species: 'rat', n: 1 }]);
  });
});

describe('a modifier or a feed counts only as its charge\'s one uninked modifier or feed, its principle inked (SPEC 11.5)', () => {
  it('a modifier beside an uninked feed counts for nothing; with the feed inked it counts', () => {
    const s = testState();
    handDeal(s, ['shrink', 'growth'], ['damp']);
    const [k, damp] = [core(s, 'shrink'), mod(s, 'damp')];
    const feed = feedKey(k, 'galvanic');
    inked(s, k, 'shrink');
    mounted(s, { cores: [k], mods: [damp] });
    trial(s, RAT_1, 3);
    expect(s.hook.trials[0]!.shots[0]!.lone).toBeNull();
    expect(tallies(s, damp)).toEqual([]);
    expect(tallies(s, feed)).toEqual([]);
    inked(s, feed, 'amount');
    // Dose 2 and the inlet's three steps at volume 2 predict 5; 3 landed.
    expect(trial(s, RAT_2, 2)).toBe('Trial 2. Rat 2. Device 1, dose 2. Mass 300 g → 120 g; smaller. 3 steps.');
    expect(tallies(s, damp)).toEqual([{ sign: 'weaker', species: 'rat', n: 1 }]);
    expect(tallies(s, feed)).toEqual([]);
    // Dose 3 and the inlet's four steps at volume 3 predict 7, held to the most there is, 6; 5 landed, a step under:
    // no more than spread could be, so nothing is signed.
    expect(trial(s, RAT_3, 3)).toBe('Trial 3. Rat 3. Device 1, dose 3. Mass 300 g → 85 g; smaller. 5 steps.');
    expect(tallies(s, damp)).toEqual([{ sign: 'weaker', species: 'rat', n: 1 }, { sign: null, species: 'rat', n: 1 }]);
  });

  it('two uninked feeds count for neither', () => {
    const s = testState();
    handDeal(s, ['shrink', 'growth']);
    const [a, b] = [core(s, 'shrink'), core(s, 'growth')];
    mounted(s, { cores: [a, b], how: 'drive', bothFed: true });
    inked(s, pairingKey('drive', a, b), 'lighten');
    // Lighten at 1 + 2 + 2 steps: far stronger than the inked pairing predicts, and it could be either inlet.
    expect(trial(s, RAT_1, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 50 g; the same size. 5 steps.');
    expect(s.hook.trials[0]).toMatchObject({ signed: false, shots: [{ lone: null }] });
    expect(tallies(s, feedKey(a, 'galvanic'))).toEqual([]);
    expect(tallies(s, feedKey(b, 'galvanic'))).toEqual([]);
  });
});

describe("the feeds' signs, each written only when what was seen can mean nothing else (SPEC 11.3)", () => {
  /** A bare device of this core, its page inked, its one fed inlet raising `q`. */
  function fed(p: PrincipleId, q: QualityId): { s: GameState; feed: string; k: string } {
    const s = testState();
    handDeal(s, [p, p === 'growth' ? 'shrink' : 'growth']);
    raises(s, q);
    const k = core(s, p);
    inked(s, k, p);
    return { s, feed: feedKey(k, 'galvanic'), k };
  }

  it('the amount: stronger, by the scale; inked as the amount on three sightings of two kinds', () => {
    const { s, feed, k } = fed('shrink', 'amount');
    mounted(s, { cores: [k] });
    expect(pageOf(s.known, feed)).toMatchObject({ role: 'feed', ink: null });
    expect(trial(s, RAT_1, 1)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 120 g; smaller. 3 steps.');
    expect(tallies(s, feed)).toEqual([{ sign: 'stronger', species: 'rat', n: 1 }]);
    trial(s, RAT_2, 1);
    expect(inkedAs(s.known, feed)).toBeNull();
    trial(s, IDS.boar, 1);
    expect(pageOf(s.known, feed)!.ink).toMatchObject({ as: 'amount', sign: 'stronger' });
  });

  it('the amount by eye alone: steps are not counted outside the chamber, so nothing is written', () => {
    const { s, feed, k } = fed('shrink', 'amount');
    rig(s, { cores: [k] });
    stand(s, 3, UPPER);
    put(s, RAT_1, 6, UPPER);
    expect(hand(s, { c: 'fire' })).toBe('Trial 1. Rat 1. Device 1, dose 1, from the hand. It grew smaller.');
    expect(s.bodies[RAT_1]!.mass).toBe(120);
    expect(tallies(s, feed)).toEqual([{ sign: null, species: 'rat', n: 1 }]);
  });

  it('how long it holds: wore off late, by a time no whole number of steps gives; inked as holds', () => {
    const { s, feed, k } = fed('lighten', 'holds');
    mounted(s, { cores: [k] });
    for (const [i, subject] of [RAT_1, RAT_2, IDS.boar].entries()) {
      trial(s, subject, 1);
      // One step: 2 hours by the inked core; the fed inlet holds it an hour more.
      advance(s, 600 + 300 - 2);
      expect(signsOn(s, feed).reduce((n, t) => n + t.n, 0)).toBe(i);
      advance(s, 3);
      expect(signsOn(s, feed).reduce((n, t) => n + t.n, 0)).toBe(i + 1);
      if (i === 0) expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. Mass 150 g → 300 g. The effect wore off, later than the inked parts predict.');
    }
    expect(signsOn(s, feed).every((t) => t.sign === 'woreOffLate')).toBe(true);
    expect(pageOf(s.known, feed)!.ink).toMatchObject({ as: 'holds', sign: 'woreOffLate' });
  });

  it('a longer hold the eye alone reads, ending when more steps would: it could be the amount, and nothing is written', () => {
    // Set holds 20 minutes a step and only the eye reads it. Raised by the amount, dose 1 holds as 3 steps would;
    // held an hour a step longer, as 4 would.
    for (const q of ['amount', 'holds'] as const) {
      const { s, feed, k } = fed('set', q);
      mounted(s, { cores: [k] });
      trial(s, RAT_1, 1);
      advance(s, HOOK.keepTicks);
      expect(s.bodies[RAT_1]!.heldFast).toBe(false);
      expect(s.known.lines.some((l) => l.phrases.some((x) => x.key === 'hook.obs.woreOff'))).toBe(true);
      expect(signsOn(s, feed)).toEqual([]);
    }
  });

  it('a change only the scale reads, made from the hand: nothing is seen to land or to wear off, and no sign is written', () => {
    const { s, feed, k } = fed('lighten', 'holds');
    rig(s, { cores: [k] });
    stand(s, 3, UPPER);
    put(s, RAT_1, 6, UPPER);
    expect(hand(s, { c: 'fire' })).toBe('Trial 1. Rat 1. Device 1, dose 1, from the hand. No effect seen.');
    expect(s.bodies[RAT_1]!.scaleMass).toBe(150);
    advance(s, 600 + 300 + 1);
    expect(s.bodies[RAT_1]!.scaleMass).toBe(300);
    expect(s.known.lines).toHaveLength(1);
    expect(tallies(s, feed)).toEqual([{ sign: null, species: 'rat', n: 1 }]);
  });

  it('the reach: a body struck beyond the reach the inked parts give; inked as the reach', () => {
    const { s, feed, k } = fed('shrink', 'reach');
    rig(s, { cores: [k] });
    stand(s, 3, UPPER);
    // Within a ray's 8 cells: as predicted.
    put(s, RAT_1, 11, UPPER);
    hand(s, { c: 'fire', at: { x: 11, y: UPPER } });
    expect(tallies(s, feed)).toEqual([{ sign: null, species: 'rat', n: 1 }]);
    put(s, RAT_1, 3, 11);
    // 9 cells off.
    put(s, RAT_2, 12, UPPER);
    expect(hand(s, { c: 'fire', at: { x: 12, y: UPPER } })).toBe('Trial 2. Rat 2. Device 1, dose 1, from the hand. It grew smaller. It was struck beyond the reach the inked parts predict.');
    expect(signsOn(s, feed)).toEqual([{ sign: 'beyondReach', species: 'rat', n: 1 }]);
    put(s, RAT_2, 3, 11);
    put(s, RAT_3, 12, UPPER);
    hand(s, { c: 'fire', at: { x: 12, y: UPPER } });
    put(s, RAT_3, 3, 11);
    expect(inkedAs(s.known, feed)).toBeNull();
    put(s, IDS.boar, 13, UPPER);
    hand(s, { c: 'fire', at: { x: 13, y: UPPER } });
    expect(pageOf(s.known, feed)!.ink).toMatchObject({ as: 'reach', sign: 'beyondReach' });
  });

  it('whether it lasts: did not wear off, once the wait is past what a longer hold could give', () => {
    const { s, feed, k } = fed('lighten', 'lasts');
    mounted(s, { cores: [k] });
    trial(s, RAT_1, 1);
    // One step: 2 hours; held by an inlet, 3. Until then it could be a hold.
    advance(s, 600 + 300 - 2);
    expect(signsOn(s, feed)).toEqual([]);
    advance(s, 3);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. The effect had not worn off.');
    expect(signsOn(s, feed)).toEqual([{ sign: 'didNotWearOff', species: 'rat', n: 1 }]);
    expect(s.bodies[RAT_1]!.scaleMass).toBe(150);
  });

  it('none of them is written beside an uninked modifier', () => {
    const s = testState();
    handDeal(s, ['shrink', 'growth'], ['delay']);
    const [k, delay] = [core(s, 'shrink'), mod(s, 'delay')];
    inked(s, k, 'shrink');
    mounted(s, { cores: [k], mods: [delay] });
    trial(s, RAT_1, 1);
    advance(s, HOOK.delayTicks);
    expect(s.bodies[RAT_1]!.mass).toBe(120);
    expect(tallies(s, feedKey(k, 'galvanic'))).toEqual([]);
    expect(tallies(s, delay)).toEqual([]);
  });
});
