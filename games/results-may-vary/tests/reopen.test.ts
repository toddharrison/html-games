// A device opened again at the bench (SPEC 10.1, 7.3), and fills sent by themselves. `build` with `device` closes
// the case on a device already made: it keeps its number, its page, its tallies, and its flaws; its page's part lines
// follow the new arrangement; the work is 10 minutes a thing added or moved and 5 a measure filled; broken off it
// takes one more flaw only if the arrangement changed, four at most; parts are paid only where it now makes more.
// `fill` works its measures in one at a time and keeps what was done. On the hand-built state; time runs through
// `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { BENCH, FORMS, mountsOf, OUTSIDE, VIAL_SHAPES, type Side } from '../src/content/bench.ts';
import { FLAW_IDS, FLAWS } from '../src/content/flaws.ts';
import { HOOK } from '../src/content/hook.ts';
import type { PrincipleId } from '../src/content/principles.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { rollSpread } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { feedKey, pageOf, sayLine } from '../src/sim/hook/notebook.ts';
import { heldCount, heldPieces, heldSources } from '../src/sim/hook/pieces.ts';
import type { Build, Device, Source } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { IDS, handDeal, heldPack, rayBuild, testState } from './helpers.ts';

const F = IDS.fixture;
const RATS = IDS.rats;
const M = mountsOf('ray');
const at = (side: Side, x: number, y: number) => M.findIndex((q) => q.side === side && q.x === x && q.y === y);

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

/** Work at the bench until it is done: how many ticks it took. */
function work(s: GameState): number {
  let n = 0;
  while (s.hook.bench) {
    advance(s, 1);
    n++;
  }
  return n;
}

function noSpread(s: GameState): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`spread-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === 0) {
      s.rng.trials = r;
      return;
    }
  }
}

function refused(s: GameState, cmd: Command): void {
  const before = hashState(s);
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(false);
  expect(hashState(s), JSON.stringify(cmd)).toBe(before);
}

/** The hand-built state dealt a growth and a shrink core, an amplify and a damp, the scientist at the workbench. */
function atBench(cores: PrincipleId[] = ['growth', 'shrink']): { s: GameState; g: string; amp: string; damp: string } {
  const s = testState();
  handDeal(s, cores, ['amplify', 'damp']);
  s.scientist.at = F.workbench;
  return { s, g: s.laws.cores[0]!.look, amp: s.laws.mods[0]!.look, damp: s.laws.mods[1]!.look };
}

/** The plain ray of these kinds built and lying on the bench (tests/helpers.ts `rayBuild`: its pack full, 11 things with no modifier). */
function built(s: GameState, core: string, mods: string[] = []): Device {
  expect(applyCommand(s, { c: 'build', build: rayBuild(s, core, mods) })).toBe(true);
  work(s);
  return s.hook.devices.at(-1)!;
}

const packOf = (s: GameState, d: Device): Source => s.hook.sources[d.build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!;
const flawsOf = (s: GameState, n: number) => s.laws.flaws.filter((f) => f.device === n);

/** The device's arrangement with one more modifier, a piece of this kind from the stores, where the first length of conduit after its pieces lay: one thing added. */
function withMod(s: GameState, d: Device, kind: string): Build {
  const x = d.build.placed.length;
  return { ...d.build, placed: [...d.build.placed, { piece: heldPieces(s, kind)[0]!.id, x, y: 1, r: 0 }], laid: d.build.laid.filter((c) => c.x !== x || c.y !== 1) };
}

/** The device's arrangement with every modifier lifted out, a length of conduit laid where each was. */
function bare(d: Device): Build {
  const [first, ...mods] = d.build.placed;
  return { ...d.build, placed: [first!], laid: [...d.build.laid, ...mods.map((p) => ({ conduit: 'straight' as const, x: p.x, y: 1, r: 0 as const }))] };
}

/** The device's arrangement with its barrel moved to the front of the bottom row, the row's last length an elbow down to it: three things added or moved. */
function barrelDown(d: Device): Build {
  return {
    ...d.build,
    laid: [...d.build.laid.filter((c) => c.x !== 6), { conduit: 'elbow', x: 6, y: 1, r: 0 }, { conduit: 'elbow', x: 6, y: 2, r: 2 }],
    fitted: d.build.fitted.map((f) => (f.thing === 'barrel' ? { ...f, mount: at('E', 6, 2) } : f)),
  };
}

/** The device's arrangement with a dish underneath, off a tee in the row: three things added. */
function withDish(d: Device): Build {
  return {
    ...d.build,
    laid: [...d.build.laid.filter((c) => c.x !== 5), { conduit: 'tee', x: 5, y: 1, r: 0 }, { conduit: 'straight', x: 5, y: 2, r: 1 }],
    fitted: [...d.build.fitted, { mount: at('S', 5, 2), thing: 'dish' }],
  };
}

/**
 * A ray and an emitter in one case: the growth core in the middle row fed galvanic current from a full pack on the back,
 * its charge along the row to a barrel on the front; a core of the second kind at the top's front end fed pneuma from
 * this vial on the top, its charge on to a dish on the front; a grip and a trigger underneath.
 */
function twoForms(s: GameState, g: string, vial: number): Build {
  const piece = (kind: string, inlet: Side, type: 'galvanic' | 'pneuma') => {
    const id = s.hook.pieces.length + 1;
    s.hook.pieces.push({ id, kind, shape: 'one', device: null, ruined: false, fittings: [{ x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' }, { x: 0, y: 0, side: inlet, type, dir: 'in' }] });
    return id;
  };
  const a = piece(g, 'W', 'galvanic');
  const b = piece(s.laws.cores[1]!.look, 'N', 'pneuma');
  const laid: Build['laid'] = [];
  for (let x = 1; x < 7; x++) laid.push({ conduit: 'straight', x, y: 1, r: 0 });
  laid.push({ conduit: 'straight', x: 6, y: 0, r: 0 });
  return {
    case: 'ray',
    placed: [
      { piece: a, x: 0, y: 1, r: 0 },
      { piece: b, x: 5, y: 0, r: 0 },
    ],
    laid,
    fitted: [
      { mount: at('W', 0, 1), thing: 'pack', source: heldPack(s) },
      { mount: at('N', 5, 0), thing: 'vial', source: vial },
      { mount: at('E', 6, 1), thing: 'barrel' },
      { mount: at('E', 6, 0), thing: 'dish' },
      { mount: at('S', 1, 2), thing: 'grip' },
      { mount: at('S', 3, 2), thing: 'trigger' },
    ],
  };
}

/** The device in hand mounted, and a trial on this body at dose 1 with no spread: its line. */
function tried(s: GameState, body: number): string {
  const c = s.hook.chamber;
  s.scientist.at = F.console;
  if (c.device === null) {
    expect(applyCommand(s, { c: 'mount' })).toBe(true);
    advance(s, HOOK.mountTicks);
  }
  if (c.subject !== null) expect(applyCommand(s, { c: 'release' })).toBe(true);
  expect(applyCommand(s, { c: 'load', body })).toBe(true);
  advance(s, HOOK.loadTicks);
  noSpread(s);
  expect(applyCommand(s, { c: 'trial' })).toBe(true);
  advance(s, HOOK.trialTicks);
  return sayLine(s.known.lines.find((l) => l.trial === s.hook.trials.length)!);
}

describe('a device opened again (SPEC 10.1)', () => {
  it('keeps its number, its page, its tallies, and its flaws; its part lines follow the new arrangement; what was written stays', () => {
    const { s, g, amp, damp } = atBench();
    const d = built(s, g, [amp]);
    const feed = feedKey(g, 'galvanic');
    const page = s.known.devices[0]!;
    expect(page).toMatchObject({ n: 1, parts: [g, amp, feed] });
    // One flaw from the fever: made a misfire that shows at once, then one that never does.
    expect(flawsOf(s, 1)).toHaveLength(1);
    Object.assign(flawsOf(s, 1)[0]!, { flaw: 'misfire', odds: 1 });
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    tried(s, RATS[0]!);
    flawsOf(s, 1)[0]!.odds = 1_000_000_000;
    const line = tried(s, RATS[1]!);
    // Growth at the dose, the pack's two steps, and the amplify's two: 5.
    expect(line).toBe('Trial 2. Rat 2. Device 1, dose 1. Mass 300 g → 1,050 g; larger.');
    expect(page).toMatchObject({ trials: [1, 2], flaws: [{ flaw: 'misfire', n: 1 }] });
    const tallies = structuredClone(pageOf(s.known, g)!.tallies);
    expect(tallies).toEqual([{ sign: 'larger', species: 'rat', n: 1 }]);
    const [lines, laws, trials] = [structuredClone(s.known.lines), structuredClone(flawsOf(s, 1)), structuredClone(s.hook.trials)];
    const ampPiece = d.build.placed[1]!.piece;

    // Opened in hand at the bench: the amplify lifted out, a damp put in its place.
    expect(applyCommand(s, { c: 'unmount' })).toBe(true);
    s.scientist.at = F.workbench;
    const base: Build = { ...d.build, placed: [d.build.placed[0]!] };
    const now: Build = { ...base, placed: [...base.placed, { piece: heldPieces(s, damp)[0]!.id, x: 1, y: 1, r: 0 }] };
    expect(applyCommand(s, { c: 'build', build: now, device: 1 })).toBe(true);
    expect(s.hook.bench).toMatchObject({ job: 'fever', device: 1, reopened: true, need: BENCH.thingTicks });
    // It lies on the bench as it was until the work is done, and can't be taken up.
    expect(s.scientist.hand).toBeNull();
    expect(d).toMatchObject({ where: 'bench', mods: [amp] });
    refused(s, { c: 'pickup', device: 1 });
    expect(work(s)).toBe(BENCH.thingTicks);

    expect(s.hook.devices).toHaveLength(1);
    expect(s.known.devices).toHaveLength(1);
    expect(s.hook.devices[0]).toBe(d);
    expect(d).toMatchObject({ n: 1, core: g, mods: [damp], where: 'bench' });
    expect(d.build.placed).toEqual(now.placed);
    expect(d.ends[0]!.charges[0]!.mods).toEqual([damp]);
    expect(s.known.devices[0]).toBe(page);
    expect(page).toEqual({ n: 1, parts: [g, damp, feed], trials: [1, 2], flaws: [{ flaw: 'misfire', n: 1 }] });
    expect(flawsOf(s, 1)).toEqual(laws);
    expect(pageOf(s.known, g)!.tallies).toEqual(tallies);
    // The amplify's piece is back in the stores, the same piece; the damp's is in the device.
    expect(s.hook.pieces[ampPiece - 1]).toMatchObject({ kind: amp, device: null });
    expect(heldCount(s, damp)).toBe(1);
    // What was written is as it was written: the lines, and each trial with the ends it fired with.
    expect(s.known.lines).toEqual(lines);
    expect(s.hook.trials).toEqual(trials);
    expect(s.hook.trials[1]!.ends[0]!.charges[0]!.mods).toEqual([amp]);
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    // Growth at the dose and the pack's two, less the damp's two: 1.
    expect(tried(s, RATS[2]!)).toBe('Trial 3. Rat 3. Device 1, dose 1. Mass 300 g → 450 g; larger.');
    expect(page.trials).toEqual([1, 2, 3]);
  });

  it('a trial made before it was opened is read, when its effect ends, by the ends it fired with: not the arrangement since', () => {
    // A lighten core, inked; what its pack's current raises (how long it holds) not yet.
    const { s, g } = atBench(['lighten', 'growth']);
    const feed = feedKey(g, 'galvanic');
    for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = 'holds';
    pageOf(s.known, g)!.ink = { as: 'lighten', sign: 'lighter', tick: 0 };
    const d = built(s, g);
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    tried(s, RATS[0]!);
    const landed = s.tick;
    expect(s.hook.trials[0]!.shots[0]).toMatchObject({ lone: feed, end: at('E', 6, 1) });
    // Taken down and opened while the subject is kept: the barrel moved to another mount, an amplify (unknown) put in.
    expect(applyCommand(s, { c: 'unmount' })).toBe(true);
    s.scientist.at = F.workbench;
    const moved = barrelDown(d);
    expect(applyCommand(s, { c: 'build', build: moved, device: 1 })).toBe(true);
    expect(work(s)).toBe(3 * BENCH.thingTicks);
    expect(d.ends.map((e) => e.mount)).toEqual([at('E', 6, 2)]);
    // Back at the console as the effect ends: 2 hours a step by the inked core, the fed inlet an hour more.
    s.scientist.at = F.console;
    advance(s, landed + 600 + 300 - s.tick + 1);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. Rat 1. Mass 150 g → 300 g. The effect wore off, later than the inked parts predict.');
    // The trial's blank, then the sign: on the page of the feed that fired.
    expect(pageOf(s.known, feed)!.tallies).toEqual([
      { sign: null, species: 'rat', n: 1 },
      { sign: 'woreOffLate', species: 'rat', n: 1 },
    ]);
  });

  it('the work: 10 minutes a thing added or moved and 5 a measure filled; hurt or unrested slows it and adds no flaw', () => {
    const { s, g, amp } = atBench();
    const d = built(s, g);
    const pack = packOf(s, d);
    pack.level = 4;
    // One modifier in, and the pack topped up: 50 ticks and 4 measures of 25.
    expect(applyCommand(s, { c: 'build', build: withMod(s, d, amp), device: 1, fills: [{ source: pack.id, energy: 'galvanic' }] })).toBe(true);
    expect(s.hook.bench).toMatchObject({ need: BENCH.thingTicks + 4 * BENCH.fillTicks });
    expect(pack.level).toBe(OUTSIDE.pack.holds);
    // Hurt, the work goes two ticks in three.
    s.bodies[0]!.harm = 30;
    expect(work(s)).toBe(((BENCH.thingTicks + 4 * BENCH.fillTicks) * 3) / 2);
    expect(d.mods).toEqual([amp]);
    expect(flawsOf(s, 1)).toHaveLength(1);
    s.bodies[0]!.harm = 0;

    // The barrel moved and two lengths of conduit laid for it: three things. What was taken out counts for nothing.
    expect(applyCommand(s, { c: 'build', build: barrelDown(d), device: 1 })).toBe(true);
    expect(work(s)).toBe(3 * BENCH.thingTicks);
    // Fills alone: the measures.
    pack.level = 6;
    expect(applyCommand(s, { c: 'build', build: d.build, device: 1, fills: [{ source: pack.id, energy: 'galvanic' }] })).toBe(true);
    expect(work(s)).toBe(2 * BENCH.fillTicks);
    expect(pack.level).toBe(OUTSIDE.pack.holds);
    expect(flawsOf(s, 1)).toHaveLength(1);
  });

  /** The scientist steps away from the bench for a tick, mid-work, and comes back. */
  function breakOff(s: GameState): void {
    advance(s, 10);
    s.scientist.at = null;
    advance(s, 1);
    s.scientist.at = F.workbench;
  }

  it('broken off: one more flaw of another kind if something inside changed; none for fills alone; never past four', () => {
    const { s, g, amp, damp } = atBench();
    const d = built(s, g);
    const pack = packOf(s, d);
    expect(flawsOf(s, 1)).toHaveLength(1);

    // Fills alone, broken off: no flaw.
    pack.level = 2;
    expect(applyCommand(s, { c: 'build', build: d.build, device: 1, fills: [{ source: pack.id, energy: 'galvanic' }] })).toBe(true);
    breakOff(s);
    work(s);
    expect(flawsOf(s, 1)).toHaveLength(1);

    // A modifier put in, worked straight through: none. Broken off: one more.
    expect(applyCommand(s, { c: 'build', build: withMod(s, d, amp), device: 1 })).toBe(true);
    work(s);
    expect(flawsOf(s, 1)).toHaveLength(1);
    expect(applyCommand(s, { c: 'build', build: withMod(s, d, damp), device: 1 })).toBe(true);
    breakOff(s);
    work(s);
    expect(flawsOf(s, 1)).toHaveLength(2);
    expect(d.mods).toEqual([amp, damp]);

    // Opened and broken off again and again: a flaw each time, each a different kind, until it has four.
    for (const n of [3, 4, 4, 4]) {
      const next = d.mods.length ? bare(d) : withMod(s, d, amp);
      expect(applyCommand(s, { c: 'build', build: next, device: 1 })).toBe(true);
      breakOff(s);
      work(s);
      expect(flawsOf(s, 1)).toHaveLength(n);
    }
    expect(BENCH.maxFlaws).toBe(4);
    const kinds = flawsOf(s, 1).map((f) => f.flaw);
    expect(kinds.every((f, i) => kinds.indexOf(f) === i && FLAWS[f].built)).toBe(true);
    expect(FLAW_IDS.filter((f) => FLAWS[f].built).length).toBeGreaterThan(4);
    // Its page shows none of them: a flaw is tallied only when it is seen.
    expect(s.known.devices[0]!.flaws).toEqual([]);
  });

  it('parts are paid only where it now makes more than it made, and never given back', () => {
    const { s, g } = atBench();
    const d = built(s, g);
    expect(s.hook.parts).toBe(HOOK.startParts - FORMS.ray.parts);
    // A ray given a dish: an emitter's parts more.
    const plain = structuredClone(d.build);
    expect(applyCommand(s, { c: 'build', build: withDish(d), device: 1 })).toBe(true);
    expect(s.hook.parts).toBe(HOOK.startParts - FORMS.ray.parts - FORMS.emitter.parts);
    expect(work(s)).toBe(3 * BENCH.thingTicks);
    expect(d.ends.map((e) => e.thing).sort()).toEqual(['barrel', 'dish']);
    // Rearranged, making what it made: nothing.
    const paid = s.hook.parts;
    expect(applyCommand(s, { c: 'build', build: withMod(s, d, s.laws.mods[0]!.look), device: 1 })).toBe(true);
    work(s);
    expect(s.hook.parts).toBe(paid);
    // The dish taken off: nothing back.
    expect(applyCommand(s, { c: 'build', build: plain, device: 1 })).toBe(true);
    work(s);
    expect(s.hook.parts).toBe(paid);
    expect(d.ends.map((e) => e.thing)).toEqual(['barrel']);
    // Short of the parts for the dish, it is refused.
    s.hook.parts = FORMS.emitter.parts - 1;
    refused(s, { c: 'build', build: withDish(d), device: 1 });
  });

  it('parts are costed by what it makes with every source full: a dish fed only by an empty vial is paid for at the closing, and never again', () => {
    const { s, g } = atBench();
    const vial = heldSources(s, 'vial')[0]!;
    expect(applyCommand(s, { c: 'build', build: twoForms(s, g, vial.id) })).toBe(true);
    expect(s.hook.parts).toBe(HOOK.startParts - FORMS.ray.parts - FORMS.emitter.parts);
    work(s);
    const d = s.hook.devices[0]!;
    // The vial empty, the dish's core is not struck: the device makes only a ray until it is filled.
    expect(d.ends.map((e) => e.thing)).toEqual(['barrel']);
    expect(applyCommand(s, { c: 'fill', fills: [{ source: vial.id, energy: 'pneuma' }], device: 1 })).toBe(true);
    work(s);
    expect(d.ends.map((e) => e.thing)).toEqual(['dish', 'barrel']);
    // Opened again and changed (the trigger moved), it pays nothing more for the dish.
    const paid = s.hook.parts;
    expect(applyCommand(s, { c: 'build', build: { ...d.build, fitted: d.build.fitted.map((f) => (f.thing === 'trigger' ? { ...f, mount: at('S', 5, 2) } : f)) }, device: 1 })).toBe(true);
    expect(s.hook.parts).toBe(paid);
  });

  it('parts are costed by what it makes with every source full: one opened and closed with a line empty is not charged again once it is filled', () => {
    const { s, g } = atBench();
    const [first, second] = heldSources(s, 'vial') as [Source, Source];
    expect(applyCommand(s, { c: 'build', build: twoForms(s, g, first.id), fills: [{ source: first.id, energy: 'pneuma' }] })).toBe(true);
    expect(s.hook.parts).toBe(HOOK.startParts - FORMS.ray.parts - FORMS.emitter.parts);
    work(s);
    const d = s.hook.devices[0]!;
    expect(d.ends.map((e) => e.thing)).toEqual(['dish', 'barrel']);
    const paid = s.hook.parts;
    // Opened, its vial swapped for an empty one: closed with the dish's line empty, it makes only a ray for now.
    const swapped: Build = { ...d.build, fitted: d.build.fitted.map((f) => (f.thing === 'vial' ? { ...f, source: second.id } : f)) };
    expect(applyCommand(s, { c: 'build', build: swapped, device: 1 })).toBe(true);
    work(s);
    expect(d.ends.map((e) => e.thing)).toEqual(['barrel']);
    expect(s.hook.parts).toBe(paid);
    // Opened again and the new vial filled: the dish was paid for when the device was made.
    expect(applyCommand(s, { c: 'build', build: d.build, device: 1, fills: [{ source: second.id, energy: 'pneuma' }] })).toBe(true);
    work(s);
    expect(d.ends.map((e) => e.thing)).toEqual(['dish', 'barrel']);
    expect(s.hook.parts).toBe(paid);
  });

  it('offered only for a device in hand or lying on the bench, at the workbench with nothing under way; nothing changed and nothing filled is refused', () => {
    const { s, g, amp } = atBench();
    const d = built(s, g);
    const other = built(s, s.laws.cores[1]!.look);
    const change = withMod(s, d, amp);
    refused(s, { c: 'build', build: structuredClone(d.build), device: 1 }); // nothing changed, nothing filled
    refused(s, { c: 'build', build: d.build, device: 1, fills: [{ source: packOf(s, d).id, energy: 'galvanic' }] }); // full: no fill a tool would make
    refused(s, { c: 'build', build: change, device: 9 });
    refused(s, { c: 'build', build: { ...change, placed: [...change.placed, { ...other.build.placed[0]!, x: 2 }] }, device: 1 }); // a piece of another device
    refused(s, { c: 'build', build: { ...change, fitted: change.fitted.map((f) => (f.thing === 'pack' ? { ...f, source: packOf(s, other).id } : f)) }, device: 1 }); // another device's pack
    refused(s, { c: 'build', build: { ...change, fitted: change.fitted.filter((f) => f.thing !== 'trigger') }, device: 1 }); // the closing rules are a new build's
    s.scientist.at = F.console;
    refused(s, { c: 'build', build: change, device: 1 });
    s.scientist.at = F.workbench;
    for (const where of ['mount', 'floor', 'broken', 'apart'] as const) {
      d.where = where;
      refused(s, { c: 'build', build: change, device: 1 });
    }
    d.where = 'bench';
    // With the bench at work on another, no.
    expect(applyCommand(s, { c: 'dismantle', device: other.n })).toBe(true);
    refused(s, { c: 'build', build: change, device: 1 });
    work(s);
    // In hand: it goes onto the bench.
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    expect(applyCommand(s, { c: 'build', build: change, device: 1 })).toBe(true);
    expect(d.where).toBe('bench');
    expect(s.scientist.hand).toBeNull();
  });

  it('an emitter opened again is switched off', () => {
    const { s, g } = atBench();
    const d = built(s, g);
    expect(applyCommand(s, { c: 'build', build: withDish(d), device: 1 })).toBe(true);
    work(s);
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    noSpread(s);
    expect(applyCommand(s, { c: 'switch' })).toBe(true);
    advance(s, s.hook.hand!.need);
    expect(d.on).toBe(true);
    s.scientist.at = F.workbench;
    expect(applyCommand(s, { c: 'build', build: barrelDown(d), device: 1 })).toBe(true);
    expect(d.on).toBe(false);
    const pulses = s.hook.trials.length;
    advance(s, 2 * FORMS.emitter.pulseTicks);
    expect(s.hook.trials).toHaveLength(pulses);
  });
});

describe('sources are kept (SPEC 10.1)', () => {
  it('unscrewed, a source goes back to the shelf holding what it held; one filled and left on the shelf keeps its fill', () => {
    const { s, g } = atBench();
    const d = built(s, g);
    const old = packOf(s, d);
    old.level = 5;
    const fresh = heldSources(s, 'pack')[0]!;
    const vial = heldSources(s, 'vial').find((x) => x.shape === 'bulb')!;
    expect(fresh.level).toBe(0);
    // The pack unscrewed and an empty one screwed on in its place, filled; a bulb filled with od and left on the shelf.
    const build: Build = { ...d.build, fitted: d.build.fitted.map((f) => (f.thing === 'pack' ? { ...f, source: fresh.id } : f)) };
    expect(applyCommand(s, { c: 'build', build, device: 1, fills: [{ source: fresh.id, energy: 'galvanic' }, { source: vial.id, energy: 'od' }] })).toBe(true);
    expect(s.hook.bench).toMatchObject({ need: BENCH.thingTicks + (OUTSIDE.pack.holds + VIAL_SHAPES.bulb.holds) * BENCH.fillTicks });
    work(s);
    expect(old).toMatchObject({ level: 5, device: null, energy: 'galvanic' });
    expect(fresh).toMatchObject({ level: OUTSIDE.pack.holds, device: 1 });
    expect(vial).toMatchObject({ level: VIAL_SHAPES.bulb.holds, energy: 'od', device: null });
    expect(heldSources(s, 'pack')).toContain(old);
    expect(packOf(s, d)).toBe(fresh);
    // Taken apart: the one it holds now goes back too, as it is.
    fresh.level = 2;
    expect(applyCommand(s, { c: 'dismantle', device: 1 })).toBe(true);
    work(s);
    expect(fresh).toMatchObject({ level: 2, device: null });
    expect(s.hook.sources.map((x) => x.id)).toEqual(s.hook.sources.map((_, i) => i + 1));
  });

  it("the grip's cell keeps its level through an opening, and a level sent for it is never trusted", () => {
    const { s, g, amp } = atBench();
    const d = built(s, g);
    const grip = () => d.build.fitted.find((f) => f.thing === 'grip')!;
    expect(grip().level ?? 0).toBe(0);
    const sent = withMod(s, d, amp);
    expect(applyCommand(s, { c: 'build', build: { ...sent, fitted: sent.fitted.map((f) => (f.thing === 'grip' ? { ...f, level: 4 } : f)) }, device: 1 })).toBe(true);
    work(s);
    expect(grip().level ?? 0).toBe(0);
    expect(applyCommand(s, { c: 'build', build: d.build, device: 1, fills: [{ grip: true }] })).toBe(true);
    expect(work(s)).toBe(OUTSIDE.grip.holds * BENCH.fillTicks);
    expect(grip().level).toBe(OUTSIDE.grip.holds);
    expect(applyCommand(s, { c: 'build', build: bare(d), device: 1 })).toBe(true);
    work(s);
    expect(grip().level).toBe(OUTSIDE.grip.holds);
  });
});

describe('fills sent by themselves (SPEC 10.1, 7.3)', () => {
  it('worked a measure at a time, 5 minutes each; broken off it keeps what was done and takes no flaw; the device waits on the bench', () => {
    const { s, g } = atBench();
    const d = built(s, g);
    const pack = packOf(s, d);
    pack.level = 3;
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    expect(applyCommand(s, { c: 'fill', fills: [{ source: pack.id, energy: 'galvanic' }], device: 1 })).toBe(true);
    expect(s.hook.bench).toEqual({ job: 'fill', device: 1, fills: [{ source: pack.id, energy: 'galvanic' }], done: 0, need: 5 * BENCH.fillTicks });
    // Nothing lands at the take; the device goes from the hand onto the bench and stays there.
    expect(pack.level).toBe(3);
    expect(d.where).toBe('bench');
    expect(s.scientist.hand).toBeNull();
    refused(s, { c: 'pickup', device: 1 });
    advance(s, BENCH.fillTicks - 1);
    expect(pack.level).toBe(3);
    advance(s, 1);
    expect(pack.level).toBe(4);
    advance(s, BENCH.fillTicks + 10);
    expect(pack.level).toBe(5);
    // Walked away: what was put in stays in, and nothing more goes in until the scientist is back.
    s.scientist.at = null;
    advance(s, 200);
    expect(pack.level).toBe(5);
    expect(s.hook.bench).toMatchObject({ job: 'fill', done: 2 * BENCH.fillTicks + 10 });
    s.scientist.at = F.workbench;
    expect(work(s)).toBe(3 * BENCH.fillTicks - 10);
    expect(pack.level).toBe(OUTSIDE.pack.holds);
    expect(flawsOf(s, 1)).toHaveLength(1);
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
  });

  it('the fills in order, a source in the stores or on the device, and the grip’s cell; a device none of them touches stays in hand', () => {
    const { s, g } = atBench();
    const d = built(s, g);
    const phial = heldSources(s, 'vial').find((x) => x.shape === 'phial')!;
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    // A vial on the shelf alone: the device is not laid down.
    expect(applyCommand(s, { c: 'fill', fills: [{ source: phial.id, energy: 'caloric' }] })).toBe(true);
    expect(s.hook.bench).toMatchObject({ job: 'fill', device: null, need: VIAL_SHAPES.phial.holds * BENCH.fillTicks });
    expect(d.where).toBe('hand');
    advance(s, BENCH.fillTicks);
    expect(phial).toMatchObject({ level: 1, energy: 'caloric' });
    work(s);
    expect(phial).toMatchObject({ level: VIAL_SHAPES.phial.holds, energy: 'caloric', device: null });

    // Another vial, then the grip's cell: the vial's measures first.
    const bulb = heldSources(s, 'vial').find((x) => x.shape === 'bulb')!;
    const grip = () => d.build.fitted.find((f) => f.thing === 'grip')!.level ?? 0;
    expect(applyCommand(s, { c: 'fill', fills: [{ source: bulb.id, energy: 'od' }, { grip: true }], device: 1 })).toBe(true);
    expect(s.hook.bench).toMatchObject({ device: 1, need: (VIAL_SHAPES.bulb.holds + OUTSIDE.grip.holds) * BENCH.fillTicks });
    expect(d.where).toBe('bench');
    advance(s, VIAL_SHAPES.bulb.holds * BENCH.fillTicks);
    expect([bulb.level, grip()]).toEqual([VIAL_SHAPES.bulb.holds, 0]);
    advance(s, BENCH.fillTicks);
    expect(grip()).toBe(1);
    work(s);
    expect(grip()).toBe(OUTSIDE.grip.holds);
  });

  it('refused: no fills, a fill no tool would make, a source on another device, a device not at hand, away from the bench, the bench at work', () => {
    const { s, g } = atBench();
    const d = built(s, g);
    const other = built(s, s.laws.cores[1]!.look);
    const [pack, theirs] = [packOf(s, d), packOf(s, other)];
    const vial = heldSources(s, 'vial')[0]!;
    pack.level = 1;
    theirs.level = 1;
    const fill = { source: pack.id, energy: 'galvanic' } as const;
    refused(s, { c: 'fill', fills: [] });
    refused(s, { c: 'fill', fills: [fill] }); // on a device, and none named
    refused(s, { c: 'fill', fills: [{ source: theirs.id, energy: 'galvanic' }], device: 1 }); // on another device
    refused(s, { c: 'fill', fills: [{ source: pack.id, energy: 'pneuma' }], device: 1 }); // the bellows takes no pack
    refused(s, { c: 'fill', fills: [{ source: vial.id, energy: 'galvanic' }] }); // the dynamo takes no vial
    refused(s, { c: 'fill', fills: [fill, fill], device: 1 }); // full the second time
    refused(s, { c: 'fill', fills: [{ source: 99, energy: 'od' }] });
    refused(s, { c: 'fill', fills: [{ grip: true }] }); // no device, no grip
    refused(s, { c: 'fill', fills: [fill], device: 9 });
    refused(s, { c: 'fill', fills: 'all' as unknown as [] });
    d.where = 'mount';
    refused(s, { c: 'fill', fills: [fill], device: 1 });
    d.where = 'bench';
    s.scientist.at = F.console;
    refused(s, { c: 'fill', fills: [fill], device: 1 });
    s.scientist.at = F.workbench;
    expect(applyCommand(s, { c: 'fill', fills: [{ source: vial.id, energy: 'od' }] })).toBe(true);
    refused(s, { c: 'fill', fills: [fill], device: 1 });
    refused(s, { c: 'build', build: d.build, device: 1, fills: [fill] });
  });

  it('a device closed with an empty source is fed by it once it is filled: its ends and its page’s part lines take the feed', () => {
    const { s, g } = atBench();
    // The plain ray with its pack empty and its grip's cell charged, the grip under a second inlet of the core's.
    const piece = s.hook.pieces.length + 1;
    s.hook.pieces.push({ id: piece, kind: g, shape: 'one', device: null, ruined: false, fittings: [{ x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' }, { x: 0, y: 0, side: 'W', type: 'pneuma', dir: 'in' }, { x: 0, y: 0, side: 'S', type: 'galvanic', dir: 'in' }] });
    const phial = heldSources(s, 'vial').find((x) => x.shape === 'phial')!;
    const laid: Build['laid'] = [1, 2, 3, 4, 5, 6].map((x) => ({ conduit: 'straight', x, y: 1, r: 0 }));
    laid.push({ conduit: 'elbow', x: 0, y: 2, r: 2 }, { conduit: 'elbow', x: 1, y: 2, r: 0 });
    const build: Build = {
      case: 'ray',
      placed: [{ piece, x: 0, y: 1, r: 0 }],
      laid,
      fitted: [{ mount: at('W', 0, 1), thing: 'vial', source: phial.id }, { mount: at('S', 1, 2), thing: 'grip' }, { mount: at('S', 3, 2), thing: 'trigger' }, { mount: at('E', 6, 1), thing: 'barrel' }],
    };
    expect(applyCommand(s, { c: 'build', build, fills: [{ grip: true }] })).toBe(true);
    work(s);
    const d = s.hook.devices[0]!;
    const [galvanic, pneuma] = [feedKey(g, 'galvanic'), feedKey(g, 'pneuma')];
    expect(d.ends[0]!.charges[0]!.feeds.map((f) => f.energy)).toEqual(['galvanic']);
    expect(s.known.devices[0]!.parts).toEqual([g, galvanic]);
    expect(pageOf(s.known, pneuma)).toBeNull();
    expect(applyCommand(s, { c: 'fill', fills: [{ source: phial.id, energy: 'pneuma' }], device: 1 })).toBe(true);
    work(s);
    expect(d.ends[0]!.charges[0]!.feeds.map((f) => f.energy)).toEqual(['galvanic', 'pneuma']);
    expect(s.known.devices[0]!.parts).toEqual([g, galvanic, pneuma]);
    expect(pageOf(s.known, pneuma)).toMatchObject({ role: 'feed', ink: null, tallies: [] });
  });
});
