// The emitter (SPEC 10.6, 7.4): a device with a dish. Switched on it pulses at once and every game hour, on
// everything within its reach counted along rows and columns; fired from the hand beside a barrel its dish pulses
// once round the holder; in the mount it fills the chamber. On the hand-built state, every device built by the
// `build` command; time runs through `tickHook` alone, so nothing walks or wanders unless a test moves it.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { OUTSIDE, mountsOf, type QualityId, type Side } from '../src/content/bench.ts';
import { CELL } from '../src/content/cells.ts';
import { HOOK } from '../src/content/hook.ts';
import type { PrincipleId } from '../src/content/principles.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { rollSpread } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import type { Build, Device } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { kindAt } from '../src/sim/world.ts';
import { IDS, LOWER, UPPER, handDeal, heldPack, plainPiece, testState } from './helpers.ts';

const F = IDS.fixture;
const RATS = IDS.rats;
const core = (s: GameState, p: PrincipleId) => s.laws.cores.find((c) => c.principle === p)!.look;

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

/** Every use from here on rolls no spread. */
function noSpread(s: GameState): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`spread-${i}`, 'trials');
    const c = cloneRng(r);
    if ([1, 2, 3, 4, 5, 6, 7, 8].every(() => rollSpread(c) === 0)) {
      s.rng.trials = r;
      return;
    }
  }
}

/** What every core's galvanic inlet raises, in this deal. */
function raises(s: GameState, q: QualityId): void {
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = q;
}

/**
 * A device of one core built at the bench by the `build` command, in a ray's case, and taken up: the core at the
 * back of the middle row, fed by a battery pack; conduit along the row to the first end, on the front; a second end
 * underneath, off a tee. Its flaw never shows.
 */
function rig(s: GameState, kind: string, ends: ('barrel' | 'dish')[]): Device {
  const m = mountsOf('ray');
  const at = (side: Side, x: number, y: number) => m.findIndex((q) => q.side === side && q.x === x && q.y === y);
  s.hook.pieces.push(plainPiece(s.hook.pieces.length + 1, kind, true));
  const laid: Build['laid'] = [1, 2, 3, 4, 5, 6].map((x) => ({ conduit: ends.length > 1 && x === 5 ? ('tee' as const) : ('straight' as const), x, y: 1, r: 0 as const }));
  const fitted: Build['fitted'] = [
    { mount: at('W', 0, 1), thing: 'pack', source: heldPack(s) },
    { mount: at('S', 1, 2), thing: 'grip' },
    { mount: at('S', 3, 2), thing: 'trigger' },
    { mount: at('E', 6, 1), thing: ends[0]! },
  ];
  if (ends.length > 1) {
    laid.push({ conduit: 'straight', x: 5, y: 2, r: 1 });
    fitted.push({ mount: at('S', 5, 2), thing: ends[1]! });
  }
  s.scientist.at = F.workbench;
  expect(applyCommand(s, { c: 'build', build: { case: 'ray', placed: [{ piece: s.hook.pieces.length, x: 0, y: 1, r: 0 }], laid, fitted } })).toBe(true);
  while (s.hook.bench) advance(s, 1);
  for (const f of s.laws.flaws) f.odds = 1_000_000_000;
  const d = s.hook.devices.at(-1)!;
  expect(d.ends.map((e) => e.thing).sort()).toEqual([...ends].sort());
  expect(applyCommand(s, { c: 'pickup', device: d.n })).toBe(true);
  noSpread(s);
  return d;
}

/** How many measures are left in the device's battery pack. */
const left = (s: GameState, d: Device) => s.hook.sources[d.build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!.level;
const FULL = OUTSIDE.pack.holds;

/** The scientist standing with feet in cell (x, row), facing `facing`. */
function stand(s: GameState, x: number, facing: -1 | 1 = 1, row = LOWER): void {
  const me = s.bodies[0]!;
  me.x = x * 1000 + 500;
  me.y = (row + 1) * 1000;
  me.facing = facing;
  s.scientist.at = null;
}

/** A body put loose on the floor with its feet in cell (x, row). */
function put(s: GameState, id: number, x: number, row = LOWER): void {
  const b = s.bodies[id]!;
  b.place = 'loose';
  b.x = x * 1000 + 500;
  b.y = (row + 1) * 1000;
}

/** A job of the hands, waited out. */
function hand(s: GameState, cmd: Command): void {
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(true);
  advance(s, s.hook.hand!.need);
  expect(s.hook.hand).toBeNull();
}

function refused(s: GameState, cmd: Command): void {
  const before = hashState(s);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(false);
  expect(hashState(s), JSON.stringify(cmd)).toBe(before);
}

/** How many times something has landed on each of these bodies and is still in force. */
const landings = (s: GameState, ids: readonly number[]) => ids.map((id) => s.hook.effects.filter((e) => e.body === id).length);

/** The state with a lighten emitter built (its fed inlet raising `q`) and in hand, the scientist standing at x 5. */
function withEmitter(q: QualityId): { s: GameState; d: Device } {
  const s = testState();
  handDeal(s, ['lighten', 'growth']);
  raises(s, q);
  const d = rig(s, core(s, 'lighten'), ['dish']);
  stand(s, 5);
  return { s, d };
}

describe('an emitter switched on (SPEC 10.6, 7.4)', () => {
  it('pulses at once and every game hour while it is on, a measure a pulse at dial 1, until the pack feeds it nothing', () => {
    // The fed inlet raises the amount: dose 1, less the emitter's step, and two for the inlet: 2 steps.
    const { s, d } = withEmitter('amount');
    put(s, RATS[0], 6);
    hand(s, { c: 'drop' });
    expect(d).toMatchObject({ where: 'floor', at: { x: 5, y: LOWER }, on: false });
    expect(landings(s, [RATS[0]])).toEqual([0]);
    hand(s, { c: 'switch' });
    expect(d.on).toBe(true);
    expect(landings(s, [RATS[0], 0])).toEqual([1, 1]);
    // Lighten at 2 steps: a 300 g rat weighs as 100 g.
    expect(s.bodies[RATS[0]]!.scaleMass).toBe(100);
    expect(left(s, d)).toBe(FULL - 1);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1. The applicant. Device 1, dose 1, pulsed. No effect seen.');

    advance(s, 299);
    expect(landings(s, [RATS[0]])).toEqual([1]);
    advance(s, 1);
    expect(landings(s, [RATS[0]])).toEqual([2]);
    expect(left(s, d)).toBe(FULL - 2);
    expect(s.hook.trials.map((t) => t.from)).toEqual(['pulse', 'pulse']);

    // Eight measures, eight pulses: after the last it is off, and the hour after nothing lands.
    advance(s, 5 * 300);
    expect(d.on).toBe(true);
    advance(s, 300);
    expect(left(s, d)).toBe(0);
    expect(d.on).toBe(false);
    const after = s.hook.trials.length;
    expect(after).toBe(FULL);
    advance(s, 300);
    expect(s.hook.trials.length).toBe(after);
  });

  it('lands on everything within 2 cells counted along rows and columns, the one who switched it too, and nothing 3 off', () => {
    const { s } = withEmitter('amount');
    put(s, RATS[0], 7); // 2 along the row
    put(s, RATS[1], 8); // 3 along the row
    put(s, RATS[2], 6, LOWER - 1); // 1 along, 1 up
    put(s, RATS[3], 7, LOWER - 1); // 2 along, 1 up
    put(s, RATS[4], 3); // 2 the other way
    hand(s, { c: 'drop' });
    hand(s, { c: 'switch' });
    expect(landings(s, [RATS[0], RATS[1], RATS[2], RATS[3], RATS[4], 0])).toEqual([1, 0, 1, 0, 1, 1]);
    expect(s.hook.pulses).toEqual([{ device: 1, x: 5, y: LOWER, tick: s.tick - 1 }]);
  });

  it('a fed inlet that raises the reach widens the field a cell', () => {
    // Nothing raises the amount: dose 2, less the emitter's step, is 1 step.
    const { s } = withEmitter('reach');
    put(s, RATS[0], 8); // 3 along the row
    put(s, RATS[1], 9); // 4 along the row
    put(s, RATS[2], 7, LOWER - 1); // 2 along, 1 up
    put(s, RATS[3], 8, LOWER - 1); // 3 along, 1 up
    hand(s, { c: 'dial', n: 2 });
    hand(s, { c: 'drop' });
    hand(s, { c: 'switch' });
    expect(landings(s, [RATS[0], RATS[1], RATS[2], RATS[3]])).toEqual([1, 0, 1, 0]);
    expect(s.bodies[RATS[0]]!.scaleMass).toBe(150);
  });

  it('switched off, it does not pulse; it may be switched in the hand, and pulses round the holder as it is carried', () => {
    const { s, d } = withEmitter('amount');
    put(s, RATS[0], 6);
    put(s, RATS[1], 20);
    hand(s, { c: 'switch' });
    expect(d).toMatchObject({ where: 'hand', on: true });
    expect(landings(s, [RATS[0], RATS[1]])).toEqual([1, 0]);
    // Carried along the row: the next pulse is round where the holder then stands.
    stand(s, 19);
    advance(s, 300);
    expect(landings(s, [RATS[0], RATS[1]])).toEqual([1, 1]);
    expect(s.hook.pulses.at(-1)).toMatchObject({ x: 19, y: LOWER - 1 });
    hand(s, { c: 'switch' });
    expect(d.on).toBe(false);
    const measures = left(s, d);
    advance(s, 2 * 300);
    expect(landings(s, [RATS[0], RATS[1]])).toEqual([1, 1]);
    expect(left(s, d)).toBe(measures);
    // A pulse is listed for an hour.
    expect(s.hook.pulses).toEqual([]);
  });

  it('a pulse the scientist does not see still lands, and is no trial', () => {
    const { s, d } = withEmitter('amount');
    put(s, RATS[0], 6);
    hand(s, { c: 'drop' });
    hand(s, { c: 'switch' });
    stand(s, 5, 1, UPPER);
    advance(s, 300);
    expect(landings(s, [RATS[0], 0])).toEqual([2, 1]);
    expect(left(s, d)).toBe(FULL - 2);
    expect(s.hook.trials.length).toBe(1);
    expect(s.known.lines.length).toBe(1);
    expect(s.hook.pulses.length).toBe(1);
  });
});

describe("the base in a dish's field (SPEC 10.4, 10.6)", () => {
  /** An emitter of this core at dial 2 (1 step: nothing raises its amount), set down at the scientist's feet at x 8 and switched on. */
  function pulsed(p: PrincipleId): GameState {
    const s = testState();
    handDeal(s, [p, p === 'growth' ? 'shrink' : 'growth']);
    raises(s, 'holds');
    rig(s, core(s, p), ['dish']);
    stand(s, 8);
    hand(s, { c: 'dial', n: 2 });
    hand(s, { c: 'drop' });
    hand(s, { c: 'switch' });
    return s;
  }
  const kinds = (s: GameState, cells: [number, number][]) => cells.map(([x, y]) => kindAt(s.world, x, y));

  it('every cell within its reach is struck once, the cell it lies in and cells a body stands in left alone, and nothing past the field', () => {
    const s = pulsed('shrink');
    // The rock under the floor within 2 cells of (8, 11): three in the row below, one below that.
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1. The applicant. Device 1, dose 2, pulsed. It grew smaller. The rock about it was taken away, leaving no spoil. Cells opened: 4.');
    expect(kinds(s, [[7, LOWER + 1], [8, LOWER + 1], [9, LOWER + 1], [8, LOWER + 2]])).toEqual([CELL.air, CELL.air, CELL.air, CELL.air]);
    expect(kinds(s, [[6, LOWER + 1], [10, LOWER + 1], [7, LOWER + 2], [9, LOWER + 2], [8, LOWER + 3]])).toEqual(new Array(5).fill(CELL.basalt));
  });

  it('a passing change to the field is one note, and is undone together when it ends', () => {
    const s = pulsed('set');
    // The open cells within 2 of (8, 11), but its own, the one the applicant's head is in, and the ladder's.
    const held: [number, number][] = [[6, LOWER], [7, LOWER], [9, LOWER], [7, LOWER - 1], [9, LOWER - 1], [8, LOWER - 2]];
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1. The applicant. Device 1, dose 2, pulsed. It was held fast where it stood. The air about it set solid. Cells held: 6.');
    expect(kinds(s, held)).toEqual(new Array(6).fill(CELL.heldAir));
    expect(kinds(s, [[8, LOWER], [8, LOWER - 1], [10, LOWER], [5, LOWER], [11, LOWER]])).toEqual(new Array(5).fill(CELL.air));
    // Set holds 20 minutes a step, and the fed inlet its volume in hours more: two, at dial 2.
    advance(s, 100 + 300);
    expect(kinds(s, held)).toEqual(new Array(6).fill(CELL.heldAir));
    advance(s, 300);
    expect(kinds(s, held)).toEqual(new Array(6).fill(CELL.air));
  });
});

describe('a dish fired with a barrel, and in the mount (SPEC 10.6)', () => {
  it('from the hand the barrel fires along the aimed line and the dish pulses once round the holder: one use, one dose', () => {
    const s = testState();
    handDeal(s, ['lighten', 'growth']);
    const d = rig(s, core(s, 'lighten'), ['barrel', 'dish']);
    stand(s, 5);
    put(s, RATS[0], 10); // on the line, 5 cells off
    put(s, RATS[1], 4); // behind, within the dish's 2 cells of the hand
    put(s, RATS[2], 12);
    hand(s, { c: 'fire', at: { x: 10, y: LOWER } });
    expect(landings(s, [RATS[0], RATS[1], RATS[2], 0])).toEqual([1, 1, 0, 1]);
    // The barrel's charge at dose 1 with its amount raised is 3 steps; the dish's a step less.
    expect(s.bodies[RATS[0]]!.scaleMass).toBe(75);
    expect(s.bodies[RATS[1]]!.scaleMass).toBe(100);
    expect(left(s, d)).toBe(FULL - 1);
    expect(s.hook.trials).toHaveLength(1);
    expect(s.hook.trials[0]).toMatchObject({ from: 'hand', subject: RATS[0], shots: [{ subject: RATS[0] }, { subject: 0 }] });
    expect(s.hook.pulses).toEqual([{ device: d.n, x: 5, y: LOWER - 1, tick: s.tick - 1 }]);
    expect(d.on).toBe(false);
    // Nothing more an hour on: the dish pulsed with the use, and is not on.
    advance(s, 300);
    expect(landings(s, [RATS[0], RATS[1], RATS[2], 0])).toEqual([1, 1, 0, 1]);
  });

  it('an emitter is not fired from the hand', () => {
    const { s } = withEmitter('amount');
    put(s, RATS[0], 7);
    refused(s, { c: 'fire' });
    refused(s, { c: 'fire', at: { x: 7, y: LOWER } });
    refused(s, { c: 'fire', at: 'self' });
  });

  it('mounted, it fills the chamber: the trial lands it on the subject, a step under a ray, and nothing pulses by the hour', () => {
    const { s, d } = withEmitter('amount');
    hand(s, { c: 'switch' });
    s.scientist.at = F.console;
    expect(applyCommand(s, { c: 'mount' })).toBe(true);
    advance(s, HOOK.mountTicks);
    // It goes into the mount switched off.
    expect(d).toMatchObject({ where: 'mount', on: false });
    refused(s, { c: 'switch', device: d.n });
    const before = landings(s, [...RATS, 0]);
    advance(s, 300);
    expect(landings(s, [...RATS, 0])).toEqual(before);

    expect(applyCommand(s, { c: 'load', body: RATS[0] })).toBe(true);
    advance(s, HOOK.loadTicks);
    expect(applyCommand(s, { c: 'trial' })).toBe(true);
    advance(s, HOOK.trialTicks);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 2. Rat 1. Device 1, dose 1. Mass 300 g → 100 g; the same size.');
    expect(landings(s, RATS)).toEqual([1, 0, 0, 0, 0, 0]);
    expect(s.hook.trials.at(-1)).toMatchObject({ from: 'chamber', subject: RATS[0] });
  });
});

describe('the switch (SPEC 7.4)', () => {
  it('with no device named: the emitter in hand, else one lying in reach', () => {
    const { s, d } = withEmitter('amount');
    hand(s, { c: 'switch' });
    expect(d.on).toBe(true);
    hand(s, { c: 'switch' });
    hand(s, { c: 'drop' });
    hand(s, { c: 'switch' });
    expect(d.on).toBe(true);
    hand(s, { c: 'switch', device: d.n });
    expect(d.on).toBe(false);
    // Lying a cell ahead is in reach; two ahead is not.
    stand(s, 4);
    hand(s, { c: 'switch' });
    expect(d.on).toBe(true);
    stand(s, 3);
    refused(s, { c: 'switch' });
    refused(s, { c: 'switch', device: d.n });
  });

  it('is refused for a device with no dish, with nothing its sources can strike a core with, when the run has ended, and for no device', () => {
    const s = testState();
    handDeal(s, ['lighten', 'growth']);
    const ray = rig(s, core(s, 'growth'), ['barrel']);
    stand(s, 5);
    refused(s, { c: 'switch' });
    refused(s, { c: 'switch', device: ray.n });
    refused(s, { c: 'switch', device: 9 });
    hand(s, { c: 'drop' });
    refused(s, { c: 'switch' });

    const d = rig(s, core(s, 'lighten'), ['dish']);
    stand(s, 8);
    s.ending = { kind: 'killed', tick: 0 };
    refused(s, { c: 'switch' });
    s.ending = null;
    // Four pulses at dial 2 draw the pack's eight measures: it goes off, and will not go on again until it is filled.
    hand(s, { c: 'dial', n: 2 });
    hand(s, { c: 'switch' });
    advance(s, 2 * 300);
    expect(d.on).toBe(true);
    advance(s, 300);
    expect(left(s, d)).toBe(0);
    expect(d.on).toBe(false);
    refused(s, { c: 'switch' });
    // Turning the dial down does not help: an empty pack gives nothing at any dose.
    hand(s, { c: 'dial', n: 1 });
    refused(s, { c: 'switch' });
  });
});
