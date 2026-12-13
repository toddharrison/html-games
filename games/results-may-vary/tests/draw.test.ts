// A use draws on the device's sources (SPEC 10.1, 10.7): each inlet asks the dial's dose in measures of its line, the
// line's sources give in mount order through their glass, and the inlet's share is its volume, 1 to 3. What a fed inlet
// raises goes by its volume; an inlet given nothing is not fed and the device acts without it; with no core struck the
// use is refused. Devices are built by the `build` command with their fills, on the hand-built state; time runs
// through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { mountsOf, OUTSIDE, VIAL_SHAPES, type EnergyId, type QualityId, type Side, type VialShapeId } from '../src/content/bench.ts';
import { HOOK } from '../src/content/hook.ts';
import type { PrincipleId } from '../src/content/principles.ts';
import { say } from '../src/content/text/index.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { rollSpread, shrunk } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { endsAt } from '../src/sim/hook/lines.ts';
import { endParts, feedKey, pageOf, pairingKey, sayLine } from '../src/sim/hook/notebook.ts';
import { heldSources } from '../src/sim/hook/pieces.ts';
import { giveSource } from '../src/sim/hook/stores.ts';
import { actOf } from '../src/sim/hook/trial.ts';
import type { Build, Device, End, Fitting, Source, Trial } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { heldNote, unfedNote } from '../src/ui/papers/console.ts';
import { predictEnds } from '../src/ui/papers/pages.ts';
import { IDS, LOWER, UPPER, handDeal, testState } from './helpers.ts';

const F = IDS.fixture;
const RATS = IDS.rats;
const core = (s: GameState, p: PrincipleId) => s.laws.cores.find((c) => c.principle === p)!.look;

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

/** The trials stream set so the next use rolls no spread. */
function noSpread(s: GameState): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`spread-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === 0) {
      s.rng.trials = r;
      return;
    }
  }
}

/** What every core's inlet of this energy raises, in this deal. */
function raises(s: GameState, energy: EnergyId, q: QualityId): void {
  for (const f of s.laws.feeds) if (f.energy === energy) f.raises = q;
}

/** A page inked by hand, as if established before. */
function inked(s: GameState, key: string, as: string): void {
  pageOf(s.known, key)!.ink = { as: as as PrincipleId, sign: 'larger', tick: 0 };
}

type Glass = VialShapeId | 'pack';

interface Rig {
  /** The sources on the core's line, in mount order: a pack gives galvanic current, a vial is filled with pneuma. One or two. */
  sources: Glass[];
  /** How many of the core's inlets the line runs to. */
  inlets?: 1 | 2;
  /** A second line, to an inlet of the core's own underneath: a vial of this shape, filled with pneuma (the first line a pack's). */
  under?: VialShapeId;
  principle?: PrincipleId;
  end?: 'barrel' | 'dish';
}

/** A source of this glass from the stores, empty: one given if none is there. */
function glass(s: GameState, g: Glass, taken: Source[]): Source {
  const free = heldSources(s, g === 'pack' ? 'pack' : 'vial').find((x) => !taken.includes(x) && (g === 'pack' || x.shape === g));
  return free ?? (g === 'pack' ? giveSource(s, 'pack') : giveSource(s, 'vial', g));
}

/**
 * The arrangement of a rig, in a ray's case, with its fills: one core in the middle row, its charge out east along the
 * row to the end on the front; its line's sources on the back wall (and, the first of two, on the top), brass from them
 * to its west inlet (and round underneath to its south inlet, for two); a grip and a trigger underneath, the grip over
 * nothing. A new core piece is made for it.
 */
function arranged(s: GameState, r: Rig): { build: Build; fills: { source: number; energy: EnergyId }[]; srcs: Source[] } {
  const m = mountsOf('ray');
  const at = (side: Side, x: number, y: number) => m.findIndex((q) => q.side === side && q.x === x && q.y === y);
  const energy: EnergyId = r.sources[0] === 'pack' ? 'galvanic' : 'pneuma';
  const two = r.inlets === 2;
  const pair = r.sources.length === 2;
  const x = pair ? 2 : two || r.under ? 1 : 0;
  const fittings: Fitting[] = [
    { x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' },
    { x: 0, y: 0, side: 'W', type: energy, dir: 'in' },
  ];
  if (two) fittings.push({ x: 0, y: 0, side: 'S', type: energy, dir: 'in' });
  if (r.under) fittings.push({ x: 0, y: 0, side: 'S', type: 'pneuma', dir: 'in' });
  const piece = s.hook.pieces.length + 1;
  s.hook.pieces.push({ id: piece, kind: core(s, r.principle ?? 'shrink'), shape: 'one', fittings, device: null, ruined: false });

  const laid: Build['laid'] = [];
  for (let i = x + 1; i < 7; i++) laid.push({ conduit: 'straight', x: i, y: 1, r: 0 });
  if (two) laid.push({ conduit: 'tee', x: 0, y: 1, r: 0 }, { conduit: 'elbow', x: 0, y: 2, r: 2 }, { conduit: 'elbow', x: 1, y: 2, r: 1 });
  if (pair) laid.push({ conduit: 'straight', x: 0, y: 1, r: 0 }, { conduit: 'tee', x: 1, y: 1, r: 2 }, { conduit: 'straight', x: 1, y: 0, r: 1 });
  if (r.under) laid.push({ conduit: 'straight', x: 0, y: 1, r: 0 }, { conduit: 'straight', x: 1, y: 2, r: 1 });

  const srcs: Source[] = [];
  for (const g of r.sources) srcs.push(glass(s, g, srcs));
  const mounts = pair ? [at('N', 1, 0), at('W', 0, 1)] : [at('W', 0, 1)];
  const fitted: Build['fitted'] = srcs.map((src, i) => ({ mount: mounts[i]!, thing: src.thing, source: src.id }));
  const fills = srcs.map((src) => ({ source: src.id, energy }));
  if (r.under) {
    const v = glass(s, r.under, srcs);
    srcs.push(v);
    fitted.push({ mount: at('S', 1, 2), thing: 'vial', source: v.id });
    fills.push({ source: v.id, energy: 'pneuma' });
  }
  fitted.push({ mount: at('S', 5, 2), thing: 'grip' }, { mount: at('S', 3, 2), thing: 'trigger' }, { mount: at('E', 6, 1), thing: r.end ?? 'barrel' });
  return { build: { case: 'ray', placed: [{ piece, x, y: 1, r: 0 }], laid, fitted }, fills, srcs };
}

/** A rig built at the bench with every source filled, and taken up; its flaw never shows. Its sources, as fitted. */
function rig(s: GameState, r: Rig): { d: Device; srcs: Source[] } {
  const a = arranged(s, r);
  s.scientist.at = F.workbench;
  expect(applyCommand(s, { c: 'build', build: a.build, fills: a.fills }), JSON.stringify(r)).toBe(true);
  while (s.hook.bench) advance(s, 1);
  for (const f of s.laws.flaws) f.odds = 1_000_000_000;
  const d = s.hook.devices.at(-1)!;
  expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(true);
  return { d, srcs: a.srcs };
}

/** The device in hand put in the mount. */
function mount(s: GameState): void {
  s.scientist.at = F.console;
  expect(applyCommand(s, { c: 'mount' })).toBe(true);
  advance(s, HOOK.mountTicks);
}

/** The chamber's subject made this body and its dial this dose. */
function ready(s: GameState, body: number, dose: 1 | 2 | 3): void {
  const c = s.hook.chamber;
  s.scientist.at = F.console;
  if (c.subject !== body) {
    if (c.subject !== null) expect(applyCommand(s, { c: 'release' })).toBe(true);
    expect(applyCommand(s, { c: 'load', body })).toBe(true);
    advance(s, HOOK.loadTicks);
  }
  if (c.dose !== dose) expect(applyCommand(s, { c: 'dose', n: dose })).toBe(true);
}

/** A trial of the mounted device on this body at this dose, with no spread. */
function tried(s: GameState, body: number, dose: 1 | 2 | 3): Trial {
  ready(s, body, dose);
  noSpread(s);
  expect(applyCommand(s, { c: 'trial' })).toBe(true);
  advance(s, HOOK.trialTicks);
  return s.hook.trials.at(-1)!;
}

/** A command refused, changing nothing. */
function refused(s: GameState, cmd: Command): void {
  const before = hashState(s);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(false);
  expect(hashState(s), JSON.stringify(cmd)).toBe(before);
}

/** The volume each fed inlet was given at a trial, end by end. */
const volumes = (t: Trial) => t.ends.map((e) => endParts(e).feeds.flatMap((f) => f.volumes));
/** A trial's own line, said. */
const lineOf = (s: GameState, t: Trial) => sayLine(s.known.lines.find((l) => l.trial === t.n)!);

function dealt(cores: PrincipleId[] = ['shrink', 'growth']): GameState {
  const s = testState();
  handDeal(s, cores);
  return s;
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
  noSpread(s);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(true);
  advance(s, s.hook.hand!.need);
}

describe('the volume an inlet is given, by the glass and the dial (SPEC 10.1)', () => {
  it('a phial into one inlet gives 1 at any dial, a measure a use', () => {
    const s = dealt();
    const { srcs } = rig(s, { sources: ['phial'] });
    mount(s);
    for (const [i, dose] of ([1, 2, 3] as const).entries()) {
      expect(volumes(tried(s, RATS[i]!, dose)), `dose ${dose}`).toEqual([[1]]);
      expect(srcs[0]!.level).toBe(VIAL_SHAPES.phial.holds - 1 - i);
    }
  });

  it('a thistle tube into one inlet at dial 3 gives 3, and is empty in two uses', () => {
    const s = dealt();
    const { srcs } = rig(s, { sources: ['thistle'] });
    mount(s);
    expect(volumes(tried(s, RATS[0]!, 3))).toEqual([[3]]);
    expect(srcs[0]).toMatchObject({ level: 3, energy: 'pneuma' });
    expect(volumes(tried(s, RATS[1]!, 3))).toEqual([[3]]);
    // Drawn empty, it holds no energy: any of the three tools will take it.
    expect(srcs[0]).toMatchObject({ level: 0, energy: null });
    refused(s, { c: 'trial' });
  });

  it('a thistle tube into two inlets at dial 3 gives 1 each and draws 2: the odd measure is not drawn', () => {
    const s = dealt();
    const { srcs } = rig(s, { sources: ['thistle'], inlets: 2 });
    mount(s);
    expect(volumes(tried(s, RATS[0]!, 3))).toEqual([[1, 1]]);
    expect(srcs[0]!.level).toBe(4);
    // At dial 2 four are asked and its mouth lets three through: 1 each again.
    expect(volumes(tried(s, RATS[1]!, 2))).toEqual([[1, 1]]);
    expect(srcs[0]!.level).toBe(2);
  });

  it('a phial into two inlets feeds neither and draws nothing: the case closes, and no use of it is taken', () => {
    const s = dealt();
    const { d, srcs } = rig(s, { sources: ['phial'], inlets: 2 });
    mount(s);
    for (const dose of [1, 2, 3] as const) {
      ready(s, RATS[0]!, dose);
      refused(s, { c: 'trial' });
      expect(unfedNote(s, d, dose)).toBe(say('papers.console.unfed', { n: dose }));
    }
    expect(srcs[0]!.level).toBe(VIAL_SHAPES.phial.holds);
    expect(s.hook.trials).toEqual([]);
  });

  it('two vials on a line into one inlet at dial 3 give 3: two from the first and one from the next', () => {
    const s = dealt();
    const { srcs } = rig(s, { sources: ['vial', 'vial'] });
    expect(srcs.map((x) => x.shape)).toEqual(['vial', 'vial']);
    mount(s);
    expect(volumes(tried(s, RATS[0]!, 3))).toEqual([[3]]);
    expect(srcs.map((x) => x.level)).toEqual([4, 5]);
    // The first empty, the second gives what its glass lets through: 2.
    tried(s, RATS[1]!, 3);
    tried(s, RATS[2]!, 3);
    expect(srcs.map((x) => x.level)).toEqual([0, 3]);
    expect(volumes(tried(s, RATS[3]!, 3))).toEqual([[2]]);
    expect(srcs.map((x) => x.level)).toEqual([0, 1]);
  });

  it('a battery pack into two inlets at dial 2 gives 2 each', () => {
    const s = dealt();
    const { srcs } = rig(s, { sources: ['pack'], inlets: 2 });
    mount(s);
    expect(volumes(tried(s, RATS[0]!, 2))).toEqual([[2, 2]]);
    expect(srcs[0]!.level).toBe(OUTSIDE.pack.holds - 4);
    // Four left, six asked at dial 3: 2 each again, and the pack is empty.
    expect(volumes(tried(s, RATS[1]!, 3))).toEqual([[2, 2]]);
    expect(srcs[0]!.level).toBe(0);
  });
});

describe('what a volume does (SPEC 10.7)', () => {
  /** An end of one bare charge with one feed of these volumes. */
  const end = (s: GameState, thing: End['thing'], vols: number[]): End => ({ mount: 0, thing, charges: [{ piece: 1, kind: core(s, 'lighten'), feeds: [{ energy: 'galvanic', n: vols.length, volumes: vols }], by: null, mods: [] }] });
  const VOLUMES = [[1], [2], [3], [1, 1], [3, 3]];

  it('the amount: one step and its volume for each fed inlet; at volume 1, two', () => {
    const s = dealt(['lighten', 'growth']);
    raises(s, 'galvanic', 'amount');
    expect(VOLUMES.map((v) => actOf(s.laws, end(s, 'barrel', v), 1).raw)).toEqual([1 + 2, 1 + 3, 1 + 4, 1 + 4, 1 + 8]);
    // A dish's step less, as ever.
    expect(VOLUMES.map((v) => actOf(s.laws, end(s, 'dish', v), 1).raw)).toEqual([2, 3, 4, 4, 8]);
  });

  it("the reach: on a ray one cell and its volume; on an emitter one, or two at volume 3; at volume 1, a ray's two and an emitter's one", () => {
    const s = dealt(['lighten', 'growth']);
    raises(s, 'galvanic', 'reach');
    expect(VOLUMES.map((v) => actOf(s.laws, end(s, 'barrel', v), 1).reach)).toEqual([8 + 2, 8 + 3, 8 + 4, 8 + 4, 8 + 8]);
    expect(VOLUMES.map((v) => actOf(s.laws, end(s, 'dish', v), 1).reach)).toEqual([2 + 1, 2 + 1, 2 + 2, 2 + 2, 2 + 4]);
  });

  it('how long it holds: its volume in game hours a step, three hours a step at most in all; at volume 1, an hour', () => {
    const s = dealt(['lighten', 'growth']);
    raises(s, 'galvanic', 'holds');
    expect(VOLUMES.map((v) => actOf(s.laws, end(s, 'barrel', v), 1).hold)).toEqual([300, 600, 900, 600, 900]);
    expect(actOf(s.laws, end(s, 'barrel', [1, 1, 1, 1]), 1).hold).toBe(900);
  });

  it('whether it lasts: at any volume', () => {
    const s = dealt(['lighten', 'growth']);
    raises(s, 'galvanic', 'lasts');
    expect(VOLUMES.map((v) => actOf(s.laws, end(s, 'barrel', v), 1).lasting)).toEqual([true, true, true, true, true]);
    expect(actOf(s.laws, { ...end(s, 'barrel', [1]), charges: [{ piece: 1, kind: core(s, 'lighten'), feeds: [], by: null, mods: [] }] }, 1).lasting).toBe(false);
  });

  it('one device at dials 1, 2, and 3, a thistle tube on its inlet and then a phial: the levels, the volumes, the steps, the line', () => {
    const s = dealt();
    raises(s, 'pneuma', 'amount');
    const k = core(s, 'shrink');
    inked(s, k, 'shrink');
    const { d, srcs } = rig(s, { sources: ['thistle'] });
    const thistle = srcs[0]!;
    mount(s);
    const used: [number, number[][], string][] = [];
    const use = (rat: number, dose: 1 | 2 | 3, src: Source) => {
      const t = tried(s, rat, dose);
      used.push([src.level, volumes(t), lineOf(s, t)]);
    };
    for (const [i, dose] of ([1, 2, 3] as const).entries()) use(RATS[i]!, dose, thistle);
    // The dose, and one step and its volume: 3, 5, and 7 held to 6.
    expect(used).toEqual([
      [5, [[1]], 'Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 120 g; smaller. 3 steps.'],
      [3, [[2]], 'Trial 2. Rat 2. Device 1, dose 2. Mass 300 g → 85 g; smaller. 5 steps.'],
      [0, [[3]], 'Trial 3. Rat 3. Device 1, dose 3. Mass 300 g → 75 g; smaller. 6 steps.'],
    ]);
    expect([3, 5, 6].map((n) => shrunk(300, n))).toEqual([120, 85, 75]);

    // The same device opened again at the bench: the thistle tube unscrewed, a phial (filled) on the same mount.
    expect(applyCommand(s, { c: 'unmount' })).toBe(true);
    s.scientist.at = F.workbench;
    const phial = glass(s, 'phial', []);
    const build: Build = { ...d.build, fitted: d.build.fitted.map((f) => (f.source === thistle.id ? { ...f, source: phial.id } : f)) };
    expect(applyCommand(s, { c: 'build', build, device: d.n, fills: [{ source: phial.id, energy: 'pneuma' }] })).toBe(true);
    while (s.hook.bench) advance(s, 1);
    expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(true);
    mount(s);
    used.length = 0;
    for (const [i, dose] of ([1, 2, 3] as const).entries()) use(RATS[3 + i]!, dose, phial);
    // Volume 1 at every dial: the dose and two.
    expect(used).toEqual([
      [3, [[1]], 'Trial 4. Rat 4. Device 1, dose 1. Mass 300 g → 120 g; smaller. 3 steps.'],
      [2, [[1]], 'Trial 5. Rat 5. Device 1, dose 2. Mass 300 g → 100 g; smaller. 4 steps.'],
      [1, [[1]], 'Trial 6. Rat 6. Device 1, dose 3. Mass 300 g → 85 g; smaller. 5 steps.'],
    ]);
    // Each a step or more over what the inked core gives by itself: the feed's sign, every time.
    expect(pageOf(s.known, feedKey(k, 'pneuma'))!.tallies).toEqual([{ sign: 'stronger', species: 'rat', n: 6 }]);
  });

  it("a ray's reach by the dial: a body 11 cells off is struck at dial 2 and not at dial 1; 12 off at dial 3 and not at 2", () => {
    for (const [off, dial, struck] of [
      [11, 1, false],
      [11, 2, true],
      [12, 2, false],
      [12, 3, true],
    ] as const) {
      const s = dealt();
      raises(s, 'galvanic', 'reach');
      rig(s, { sources: ['pack'] });
      stand(s, 3, UPPER);
      put(s, RATS[0]!, 3 + off, UPPER);
      if (dial > 1) hand(s, { c: 'dial', n: dial });
      hand(s, { c: 'fire', at: { x: 3 + off, y: UPPER } });
      expect(s.bodies[RATS[0]!]!.mass, `${off} cells off at dial ${dial}`).toBe(struck ? shrunk(300, dial) : 300);
    }
  });

  it("an emitter's field by the dial: 3 cells at dials 1 and 2, 4 at dial 3", () => {
    for (const [dial, far] of [
      [2, false],
      [3, true],
    ] as const) {
      const s = dealt(['lighten', 'growth']);
      raises(s, 'galvanic', 'reach');
      const { d } = rig(s, { sources: ['pack'], principle: 'lighten', end: 'dish' });
      stand(s, 5);
      put(s, RATS[0]!, 8); // 3 along the row
      put(s, RATS[1]!, 9); // 4 along the row
      hand(s, { c: 'dial', n: dial });
      hand(s, { c: 'drop' });
      hand(s, { c: 'switch' });
      expect(d.on).toBe(true);
      const landed = (id: number) => s.hook.effects.some((e) => e.body === id);
      expect([landed(RATS[0]!), landed(RATS[1]!)], `dial ${dial}`).toEqual([true, far]);
      expect(s.hook.trials[0]!.ends.map((e) => actOf(s.laws, e, dial).reach)).toEqual([far ? 4 : 3]);
    }
  });
});

describe('a line that gives nothing (SPEC 10.1, 10.7, 11.5)', () => {
  it('a quality lost: the device acts without it, and the line, the tallies, and the prediction follow', () => {
    // A lighten core fed galvanic current by a pack (the amount, inked) and pneuma by a phial underneath (how long it
    // holds, not yet inked).
    const s = dealt(['lighten', 'growth']);
    const k = core(s, 'lighten');
    const [amount, holds] = [feedKey(k, 'galvanic'), feedKey(k, 'pneuma')];
    const { d, srcs } = rig(s, { sources: ['pack'], under: 'phial', principle: 'lighten' });
    const phial = srcs[1]!;
    inked(s, k, 'lighten');
    inked(s, amount, 'amount');
    mount(s);
    const predicted = () => predictEnds(s.known, d.ends, (dose) => endsAt(d.build, s.hook.pieces, s.hook.sources, dose))[0]!;

    // Both fed: the phial's inlet is the one unknown, and the page says nothing it will do.
    expect(predicted()).toMatchObject({ unknown: [holds], will: null });
    const first = tried(s, RATS[0]!, 1);
    expect(volumes(first)).toEqual([[1, 1]]);
    expect(first.shots[0]!.lone).toBe(holds);
    expect(lineOf(s, first)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 75 g; the same size. 3 steps.');
    expect(pageOf(s.known, holds)!.tallies).toEqual([{ sign: null, species: 'rat', n: 1 }]);
    const lasts = (rat: number) => s.hook.effects.filter((e) => e.body === rat).map((e) => e.until! - e.landedAt)[0];
    expect(lasts(RATS[0]!)).toBe(3 * (600 + 300));

    // The phial drawn empty: its inlet is not fed. The device acts as the pack alone feeds it.
    for (const rat of [RATS[1]!, RATS[2]!, RATS[3]!]) tried(s, rat, 1);
    expect(phial).toMatchObject({ level: 0, energy: null });
    const dry = tried(s, RATS[4]!, 1);
    expect(volumes(dry)).toEqual([[1]]);
    expect(dry.ends[0]!.charges[0]!.feeds.map((f) => f.energy)).toEqual(['galvanic']);
    expect(lineOf(s, dry)).toBe('Trial 5. Rat 5. Device 1, dose 1. Mass 300 g → 75 g; the same size. 3 steps.');
    expect(lasts(RATS[4]!)).toBe(3 * 600);
    // Nothing unknown acted: the trial counts for no page, and the unfed inlet's page takes nothing, not even a blank.
    expect(dry.shots[0]!.lone).toBeNull();
    expect(pageOf(s.known, holds)!.tallies).toEqual([{ sign: null, species: 'rat', n: 4 }]);
    // The page now says what it will do, without the inlet: lighten's 2 hours a step and no more.
    expect(predicted()).toMatchObject({ unknown: [], will: { principle: 'lighten', steps: [3, 5, 6], holds: [600, 600, 600] } });
    // The earlier trial keeps the ends it fired with.
    expect(volumes(first)).toEqual([[1, 1]]);
  });

  /** Two cores, the pack feeding the first and the grip's cell the second, as tests/effect.test.ts builds them. */
  function two(s: GameState, how: 'drive' | 'apart'): { d: Device; pack: Source } {
    const m = mountsOf('ray');
    const at = (side: Side, x: number, y: number) => m.findIndex((q) => q.side === side && q.x === x && q.y === y);
    const [a, b] = [s.hook.pieces.length + 1, s.hook.pieces.length + 2];
    const fits = (inlet: Side): Fitting[] => [
      { x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' },
      { x: 0, y: 0, side: inlet, type: 'galvanic', dir: 'in' },
      { x: 0, y: 0, side: 'N', type: 'charge', dir: 'in' },
    ];
    s.hook.pieces.push({ id: a, kind: core(s, 'shrink'), shape: 'one', fittings: fits('W'), device: null, ruined: false });
    s.hook.pieces.push({ id: b, kind: core(s, 'lighten'), shape: 'one', fittings: fits('S'), device: null, ruined: false });
    const pack = glass(s, 'pack', []);
    const laid: Build['laid'] = [];
    const fitted: Build['fitted'] = [{ mount: at('W', 0, 1), thing: 'pack', source: pack.id }, { mount: at('S', 3, 2), thing: 'trigger' }];
    // Driving: the first core's charge turns down into the second's charge inlet, over the grip. Apart: each its own barrel.
    const x = how === 'drive' ? 1 : 5;
    if (how === 'drive') laid.push({ conduit: 'elbow', x: 1, y: 1, r: 0 });
    else for (let i = 1; i < 7; i++) laid.push({ conduit: 'straight', x: i, y: 1, r: 0 });
    for (let i = x + 1; i < 7; i++) laid.push({ conduit: 'straight', x: i, y: 2, r: 0 });
    fitted.push({ mount: at('S', x, 2), thing: 'grip' }, { mount: at('E', 6, 2), thing: 'barrel' });
    if (how === 'apart') fitted.push({ mount: at('E', 6, 1), thing: 'barrel' });
    const build: Build = { case: 'ray', placed: [{ piece: a, x: 0, y: 1, r: 0 }, { piece: b, x, y: 2, r: 0 }], laid, fitted };
    s.scientist.at = F.workbench;
    expect(applyCommand(s, { c: 'build', build, fills: [{ source: pack.id, energy: 'galvanic' }, { grip: true }] })).toBe(true);
    while (s.hook.bench) advance(s, 1);
    for (const f of s.laws.flaws) f.odds = 1_000_000_000;
    const d = s.hook.devices.at(-1)!;
    expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(true);
    return { d, pack };
  }

  it('a core not striking: its end does not fire, and the other does as before', () => {
    const s = dealt(['shrink', 'lighten']);
    raises(s, 'galvanic', 'reach');
    const { d, pack } = two(s, 'apart');
    mount(s);
    expect(lineOf(s, tried(s, RATS[0]!, 1))).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 200 g; smaller. Mass 200 g → 100 g; the same size.');
    expect(s.hook.trials[0]!.shots).toHaveLength(2);
    // The pack empty: the shrink core is fed nothing. The grip's cell still strikes the lighten core.
    pack.level = 0;
    const t = tried(s, RATS[1]!, 1);
    expect(t.ends.map((e) => e.charges.map((c) => c.kind))).toEqual([[core(s, 'lighten')]]);
    expect(t.shots).toHaveLength(1);
    expect(lineOf(s, t)).toBe('Trial 2. Rat 2. Device 1, dose 1. Mass 300 g → 150 g; the same size.');
    expect(s.bodies[RATS[1]!]!.mass).toBe(300);
    // Its page takes the trial; the unstruck core's takes nothing.
    expect(pageOf(s.known, core(s, 'lighten'))!.tallies).toEqual([{ sign: 'lighter', species: 'rat', n: 1 }]);
    expect(pageOf(s.known, core(s, 'shrink'))!.tallies).toEqual([]);
    // The sheet predicts the one end that fires.
    expect(predictEnds(s.known, d.ends, (dose) => endsAt(d.build, s.hook.pieces, s.hook.sources, dose)).map((p) => p.unknown)).toEqual([[core(s, 'lighten'), feedKey(core(s, 'lighten'), 'galvanic')]]);
  });

  it('a driven core whose driver is not struck strikes as itself: its own principle, on its own page, not the pairing’s', () => {
    const s = dealt(['shrink', 'lighten']);
    raises(s, 'galvanic', 'reach');
    const [a, b] = [core(s, 'shrink'), core(s, 'lighten')];
    const drive = pairingKey('drive', a, b);
    const dealtAs = s.laws.pairings.find((p) => p.how === 'drive' && p.a === a && p.b === b)!;
    dealtAs.principle = 'growth';
    const { d, pack } = two(s, 'drive');
    mount(s);
    // Both fed: the pairing's principle, counted on the pairing's page.
    expect(lineOf(s, tried(s, RATS[0]!, 1))).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 450 g; larger.');
    expect(pageOf(s.known, drive)!.tallies).toEqual([{ sign: 'larger', species: 'rat', n: 1 }]);
    // The driver's pack empty: lighten strikes on the grip's cell alone, and is lighten.
    pack.level = 0;
    const t = tried(s, RATS[1]!, 1);
    expect(t.ends[0]!.charges).toMatchObject([{ kind: b, by: null }]);
    expect(lineOf(s, t)).toBe('Trial 2. Rat 2. Device 1, dose 1. Mass 300 g → 150 g; the same size.');
    expect(pageOf(s.known, b)!.tallies).toEqual([{ sign: 'lighter', species: 'rat', n: 1 }]);
    expect(pageOf(s.known, drive)!.tallies).toEqual([{ sign: 'larger', species: 'rat', n: 1 }]);
    expect(predictEnds(s.known, d.ends, (dose) => endsAt(d.build, s.hook.pieces, s.hook.sources, dose))[0]!.unknown).toEqual([b, feedKey(b, 'galvanic')]);
    // The grip's cell empty too: nothing strikes.
    d.build.fitted.find((f) => f.thing === 'grip')!.level = 0;
    refused(s, { c: 'trial' });
    expect(unfedNote(s, d, 1)).toBe(say('papers.console.dry'));
  });
});

describe('with no core struck the use is refused (SPEC 10.6)', () => {
  it('a trial, a shot from the hand, and an emitter’s switch; an emitter goes off after the pulse that leaves it nothing', () => {
    const s = dealt();
    const { d, srcs } = rig(s, { sources: ['pack'] });
    srcs[0]!.level = 0;
    stand(s, 5);
    put(s, RATS[0]!, 7);
    refused(s, { c: 'fire' });
    refused(s, { c: 'fire', at: 'self' });
    mount(s);
    ready(s, RATS[1]!, 1);
    refused(s, { c: 'trial' });
    expect(unfedNote(s, d, 1)).toBe(say('papers.console.dry'));
    // The sheet lists what the sources on a line hold: the grip's cell here feeds nothing, and is left out.
    expect(heldNote(s, d)).toBe('0 of 8 in the battery pack');

    const t = dealt(['lighten', 'growth']);
    const e = rig(t, { sources: ['phial'], principle: 'lighten', end: 'dish' });
    stand(t, 5);
    e.srcs[0]!.level = 2;
    hand(t, { c: 'switch' });
    expect(e.d.on).toBe(true);
    expect(e.srcs[0]!.level).toBe(1);
    // The second pulse takes the last measure: the next could not be made, and it is off.
    advance(t, 300);
    expect(e.srcs[0]).toMatchObject({ level: 0, energy: null });
    expect(e.d.on).toBe(false);
    refused(t, { c: 'switch' });
  });

  it('a misfire takes the draw', () => {
    const s = dealt();
    const { d, srcs } = rig(s, { sources: ['thistle'] });
    for (const f of s.laws.flaws) if (f.device === d.n) Object.assign(f, { flaw: 'misfire', odds: 1 });
    mount(s);
    const t = tried(s, RATS[0]!, 3);
    expect(lineOf(s, t)).toBe('Trial 1. Rat 1. Device 1, dose 3. The device did not fire. The measures were spent.');
    expect(s.bodies[RATS[0]!]!.mass).toBe(300);
    expect(srcs[0]!.level).toBe(3);
    expect(volumes(t)).toEqual([[3]]);
  });
});

describe('a vial at the tools (SPEC 10.1)', () => {
  it('takes pneuma, caloric, or od, whichever tool fills it first, and refuses another until a use has drawn it empty', () => {
    const s = dealt();
    s.scientist.at = F.workbench;
    const [a, b, c] = heldSources(s, 'vial');
    for (const [v, energy] of [
      [a!, 'pneuma'],
      [b!, 'caloric'],
      [c!, 'od'],
    ] as const) {
      expect(applyCommand(s, { c: 'fill', fills: [{ source: v.id, energy }] })).toBe(true);
      while (s.hook.bench) advance(s, 1);
      expect(v).toMatchObject({ energy, level: VIAL_SHAPES[v.shape!].holds, device: null });
      for (const other of ['pneuma', 'caloric', 'od'] as const) refused(s, { c: 'fill', fills: [{ source: v.id, energy: other }] }); // another's, or full
      refused(s, { c: 'fill', fills: [{ source: v.id, energy: 'galvanic' }] });
    }
    // Part drawn, it takes its own again and nothing else; drawn empty, anything.
    const { d, srcs } = rig(s, { sources: ['thistle'] });
    const thistle = srcs[0]!;
    mount(s);
    tried(s, RATS[0]!, 3);
    expect(applyCommand(s, { c: 'unmount' })).toBe(true);
    s.scientist.at = F.workbench;
    refused(s, { c: 'fill', fills: [{ source: thistle.id, energy: 'caloric' }], device: d.n });
    expect(applyCommand(s, { c: 'fill', fills: [{ source: thistle.id, energy: 'pneuma' }], device: d.n })).toBe(true);
    while (s.hook.bench) advance(s, 1);
    expect(thistle.level).toBe(6);
    expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(true);
    mount(s);
    tried(s, RATS[1]!, 3);
    tried(s, RATS[2]!, 3);
    expect(thistle).toMatchObject({ level: 0, energy: null });
    expect(applyCommand(s, { c: 'unmount' })).toBe(true);
    s.scientist.at = F.workbench;
    expect(applyCommand(s, { c: 'fill', fills: [{ source: thistle.id, energy: 'caloric' }], device: d.n })).toBe(true);
    while (s.hook.bench) advance(s, 1);
    expect(thistle).toMatchObject({ level: 6, energy: 'caloric' });
    // Caloric at a pneuma inlet feeds nothing: the device is as its sources leave it, and will not fire.
    expect(d.ends).toEqual([]);
  });
});
