// The workbench (SPEC 10.1, 7.3): closing a case (a new one, or a device opened again), the fever, filling sources at
// the tools, and taking a device apart. `build` carries the whole arrangement (sim/hook/types.ts `Build`) and the
// fills made at the tools, and is checked here: every piece and every source held in the stores (or in the device
// opened), once; each fill one its tool would make; the case's own rules with the fills made (sim/hook/flow.ts
// `closeProblems`); the parts there. Closing takes the pieces, the sources, and the parts from the stores, fills the
// sources at once, and opens the pages of the pairings its ends carry and the feeds it is fed. The fever is 10 game
// minutes for each piece, length of conduit, and thing screwed on (opened again: each added or moved), and 5 for each
// measure filled (sim/hook/lines.ts `workTicks`); work runs on the clock only on ticks the scientist is at the bench
// (slower hurt or unrested, not at all badly hurt: sim/hook/stations.ts); walking away breaks it off and coming back
// picks it up where it stopped. Done, it makes Device N on the bench, its flaws dealt from the `fever` stream into
// the laws, hidden: one, one more if the fever was broken off, one more if the scientist worked it hurt or unrested
// (SPEC 10.8), each a different kind.
//
// A device opened again (`build` with `device`) keeps its number, its page, its tallies, and its flaws. It lies on the
// bench as it was while the work goes on, then is what was closed: its build, its ends, its page's part lines. That
// work broken off deals it one more flaw only if the arrangement changed, four at most; hurt or unrested only slows it.
// `fill` is the fills by themselves (the benchtop put away): worked a measure at a time, so broken off it keeps what
// was done, and it deals no flaw. A device the bench is working on can't be taken up.
//
// The bench holds any number of finished devices: the device in hand is set down on it and any lying there taken up
// (SPEC 7.4), standing at it, at once. Taking one lying there apart (an hour) gives back its pieces and its sources,
// the same ones, each holding what it held; its parts and flaws are gone (SPEC 10.1).
//
// The device rack on the wall over it (SPEC 6.3, 7.4) fills itself from the bench: a device set down there, or made,
// opened again, or filled there, is hung on the rack's first free peg when its work is done (`hang`), and lies on the
// bench only with every peg taken. Each keeps its peg until it is taken down. A device on the rack is reached from the
// workbench as one lying on the bench is: taken up, opened again, filled, or taken apart, the work on it done on the
// bench (it comes off its peg for it).

import { pick } from '@html-games/core';
import { BENCH, CASES, CONDUIT, ENERGIES, OUTSIDE, TOOL_IDS, TOOLS } from '../../content/bench.ts';
import { FLAW_IDS, FLAW_ODDS, FLAWS } from '../../content/flaws.ts';
import { RACK } from '../../content/base.ts';
import { HOOK } from '../../content/hook.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { Command } from '../commands.ts';
import { harmState } from '../harm.ts';
import { coreOf, modOf } from '../laws.ts';
import { deviceInHand } from '../scientist.ts';
import type { GameState } from '../state.ts';
import { closeProblems, flowOf, partsFor } from './flow.ts';
import { canAct } from './held.ts';
import { applyFills, fillMeasures, makesFull, sameBuild, toolTakes, workTicks } from './lines.ts';
import { feedKey, keyOf, pageOf, pairingKey } from './notebook.ts';
import { buildKinds, fittedSource, fullOf } from './pieces.ts';
import { stationAt, worksThisTick } from './stations.ts';
import type { Build, Charge, Device, End, Fill, HookState, Piece, Source } from './types.ts';

/**
 * A page opened (idempotent): a kind met (handled), with its look, role, hum, and smell from the deal; or a pairing's
 * or a feed's, opened as a case carrying it is closed.
 */
export function meet(s: GameState, key: string): void {
  if (pageOf(s.known, key)) return;
  const k = keyOf(key);
  const core = coreOf(s.laws, key);
  const mod = modOf(s.laws, key);
  const role = k.is === 'pairing' ? 'pairing' : k.is === 'feed' ? 'feed' : isCoreLook(key) ? 'core' : 'modifier';
  s.known.kinds.push({ kind: key, role, hum: core?.hum ?? null, smell: core?.smell ?? mod?.smell ?? '', met: s.tick, tallies: [], ink: null });
}

const isInt = (v: unknown): v is number => Number.isInteger(v);
const isTurn = (v: unknown) => v === 0 || v === 1 || v === 2 || v === 3;
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

const isFlip = (v: unknown) => v === undefined || v === true;

/**
 * Is this the shape of a `Build` (a command is plain data from outside: nothing about it is trusted)? A vial or a pack
 * names its source and nothing else does; a level is a number where given (and never read from a command).
 */
function wellFormed(b: unknown): b is Build {
  if (!isObj(b) || typeof b.case !== 'string' || !Object.hasOwn(CASES, b.case)) return false;
  if (!Array.isArray(b.placed) || !Array.isArray(b.laid) || !Array.isArray(b.fitted)) return false;
  return (
    b.placed.every((p) => isObj(p) && isInt(p.piece) && isInt(p.x) && isInt(p.y) && isTurn(p.r) && isFlip(p.flip)) &&
    b.laid.every((c) => isObj(c) && typeof c.conduit === 'string' && Object.hasOwn(CONDUIT, c.conduit) && isInt(c.x) && isInt(c.y) && isTurn(c.r) && isFlip(c.flip)) &&
    b.fitted.every(
      (f) =>
        isObj(f) &&
        isInt(f.mount) &&
        typeof f.thing === 'string' &&
        Object.hasOwn(OUTSIDE, f.thing) &&
        (OUTSIDE[f.thing as keyof typeof OUTSIDE].source ? isInt(f.source) : f.source === undefined) &&
        (f.level === undefined || isInt(f.level)),
    )
  );
}

/** Is this a list of `Fill`s? */
function wellFilled(v: unknown): v is Fill[] {
  return Array.isArray(v) && v.every((f) => isObj(f) && (f.grip === true ? Object.keys(f).length === 1 : isInt(f.source) && (ENERGIES as readonly unknown[]).includes(f.energy)));
}

/** A device's blueprint lines as page keys: each core kind, each pairing its ends carry, each modifier kind, each feed fed; once each, in that order. */
function blueprintOf(build: Build, ends: End[], pieces: readonly Piece[], sources: readonly Source[]): string[] {
  const keys: string[] = [];
  const add = (k: string) => {
    if (!keys.includes(k)) keys.push(k);
  };
  const kinds = build.placed.map((p) => pieces.find((x) => x.id === p.piece)!.kind);
  for (const k of kinds) if (isCoreLook(k)) add(k);
  const drives = (c: Charge): void => {
    if (!c.by) return;
    drives(c.by);
    add(pairingKey('drive', c.by.kind, c.kind));
  };
  for (const e of ends) {
    for (const c of e.charges) drives(c);
    for (let i = 1; i < e.charges.length; i++) add(pairingKey('join', e.charges[0]!.kind, e.charges[i]!.kind));
  }
  for (const k of kinds) if (!isCoreLook(k)) add(k);
  for (const f of flowOf(build, pieces, sources).fed) add(feedKey(pieces.find((x) => x.id === f.piece)!.kind, f.energy));
  return keys;
}

export function deviceOf(s: GameState, n: number | null): Device | null {
  return n === null ? null : (s.hook.devices.find((d) => d.n === n) ?? null);
}

/** Is the device lying on the bench or hung on the rack: within reach of the workbench? */
export function atWorkbench(d: Device): boolean {
  return d.where === 'bench' || d.where === 'rack';
}

/** A device the bench may work on: in hand, lying on the bench, or on the rack (not mounted, on the floor, broken, or apart). */
function benchDevice(s: GameState, n: number): Device | null {
  const d = deviceOf(s, n);
  return d && (d.where === 'hand' || atWorkbench(d)) ? d : null;
}

/** The device goes onto the bench for the work on it, out of the hand or off its peg, an emitter switched off. */
function layOnBench(s: GameState, d: Device): void {
  if (d.where === 'hand') s.scientist.hand = null;
  d.where = 'bench';
  delete d.peg;
  d.on = false;
}

/**
 * A device at the workbench put away (set down, or its work done): hung on the device rack's first free peg, out of
 * the hand if it was there; with every peg taken (or no rack), it lies on the bench.
 */
export function hang(s: GameState, d: Device): void {
  if (d.where === 'hand') s.scientist.hand = null;
  const rack = s.fixtures.some((f) => f.kind === 'deviceRack');
  let peg = 1;
  while (peg <= RACK.pegs && s.hook.devices.some((x) => x.where === 'rack' && x.peg === peg)) peg++;
  if (rack && peg <= RACK.pegs) {
    d.where = 'rack';
    d.peg = peg;
  } else {
    d.where = 'bench';
    delete d.peg;
  }
}

/**
 * The build and the sources with these fills made, in order, each as its tool would make it on what the ones before
 * left (sim/hook/lines.ts `toolTakes`); null if any is a fill no tool would make, on a source that `may` not be
 * filled here, or of a grip the build hasn't.
 */
function filled(build: Build, sources: readonly Source[], fills: readonly Fill[], may: (src: Source) => boolean): { build: Build; sources: readonly Source[] } | null {
  let now = { build, sources };
  for (const f of fills) {
    if ('grip' in f) {
      const grip = now.build.fitted.find((x) => x.thing === 'grip');
      if (!grip || toolTakes('dynamo', 'grip', fittedSource(grip, [])) !== 'ok') return null;
    } else {
      const src = now.sources.find((x) => x.id === f.source);
      const tool = TOOL_IDS.find((t) => TOOLS[t].energy === f.energy)!;
      if (!src || !may(src) || toolTakes(tool, src.thing, src) !== 'ok') return null;
    }
    now = applyFills(now.build, now.sources, [f]);
  }
  return now;
}

/**
 * `build`: the case closed, at the workbench with nothing under way there. A new one, or with `device` that device
 * opened again (in hand or lying on the bench). Every piece placed and every source fitted is held in the stores or is
 * the opened device's (once, a source the thing it is fitted as); each fill is one its tool would make, on a source in
 * the stores or the opened device's (fitted or not), or on the build's grip; the case's own rules are met with the
 * fills made; the parts are there for what it makes with every source full (`makesFull`; opened again: only what that
 * costs over what it made so, never refunded). A device opened again with nothing changed and nothing filled is refused.
 *
 * Taken: the pieces and sources placed leave the stores and those taken out go back to them, the fills land at once (a
 * vial takes the tool's energy), the parts are spent, the pages of its pairings and feeds open, and the fever starts:
 * 10 game minutes for each piece, length of conduit, and thing screwed on (opened again: each added or moved), and 5
 * for each measure filled. A level sent on the grip is not trusted: the cell comes flat from the stock, charged only
 * by a fill; an opened device's grip keeps its cell's level. An opened device lies on the bench, switched off, as it
 * was until the work is done.
 */
export function startBuild(s: GameState, cmd: Extract<Command, { c: 'build' }>): boolean {
  if (!stationAt(s, 'workbench') || s.hook.bench || !wellFormed(cmd.build)) return false;
  const fills = cmd.fills ?? [];
  if (!wellFilled(fills)) return false;
  const was = cmd.device === undefined ? null : benchDevice(s, cmd.device);
  if (cmd.device !== undefined && !was) return false;
  /** In the stores, or in the device opened. */
  const free = (owner: number | null) => owner === null || owner === was?.n;
  const b = cmd.build;
  const ids = b.placed.map((p) => p.piece);
  if (ids.some((id, i) => ids.indexOf(id) !== i)) return false;
  const pieces = ids.map((id) => s.hook.pieces.find((p) => p.id === id));
  if (pieces.some((p) => !p || !free(p.device) || p.ruined)) return false;
  const fitted = b.fitted.filter((f) => f.source !== undefined);
  const srcIds = fitted.map((f) => f.source!);
  if (srcIds.some((id, i) => srcIds.indexOf(id) !== i)) return false;
  const srcs = fitted.map((f) => s.hook.sources.find((x) => x.id === f.source && x.thing === f.thing));
  if (srcs.some((x) => !x || !free(x.device))) return false;
  const cell = was?.build.fitted.find((f) => f.thing === 'grip')?.level;
  const sent: Build = {
    case: b.case,
    placed: b.placed.map((p) => ({ ...p })),
    laid: b.laid.map((c) => ({ ...c })),
    fitted: b.fitted.map(({ level: _level, ...f }) => (f.thing === 'grip' && cell ? { ...f, level: cell } : f)),
  };
  const now = filled(sent, s.hook.sources, fills, (src) => free(src.device));
  if (!now || closeProblems(now.build, s.hook.pieces, now.sources).length) return false;
  if (was && !fills.length && sameBuild(was.build, sent)) return false;
  const flow = flowOf(now.build, s.hook.pieces, now.sources);
  const paid = was ? partsFor(makesFull(was.build, s.hook.pieces, s.hook.sources)) : 0;
  const cost = Math.max(0, partsFor(makesFull(now.build, s.hook.pieces, now.sources)) - paid);
  if (s.hook.parts < cost) return false;
  const need = workTicks(was?.build ?? null, sent, fillMeasures(sent, s.hook.sources, fills));
  const device = was?.n ?? s.hook.devices.length + 1;
  if (was) {
    // What was in it goes back to the stores; what is in it now is taken again below.
    for (const p of s.hook.pieces) if (p.device === device) p.device = null;
    for (const x of s.hook.sources) if (x.device === device) x.device = null;
    layOnBench(s, was);
  }
  for (const p of pieces) p!.device = device;
  // The fills land, on the sources fitted and on any left in the stores.
  for (const x of s.hook.sources) {
    const made = now.sources[x.id - 1]!;
    x.level = made.level;
    x.energy = made.energy;
  }
  for (const x of srcs) x!.device = device;
  s.hook.parts -= cost;
  for (const k of blueprintOf(now.build, flow.ends, s.hook.pieces, s.hook.sources)) meet(s, k);
  s.hook.bench = { job: 'fever', device, build: now.build, ends: flow.ends, done: 0, need, brokenOff: false, hurt: false, reopened: was !== null };
  return true;
}

/**
 * `fill`: sources filled at the tools, sent by themselves (the benchtop put away, the arrangement not sent), at the
 * workbench with nothing under way there: each fill one its tool would make, on a source in the stores or on `device`
 * (in hand or lying on the bench), or on that device's grip. Taken, nothing lands yet: the work puts a measure in for
 * each 5 game minutes at the bench, the fills in order. A device that takes any of them lies on the bench, switched
 * off, until they are done.
 */
export function startFill(s: GameState, cmd: Extract<Command, { c: 'fill' }>): boolean {
  if (!stationAt(s, 'workbench') || s.hook.bench || !wellFilled(cmd.fills) || !cmd.fills.length) return false;
  const d = cmd.device === undefined ? null : benchDevice(s, cmd.device);
  if (cmd.device !== undefined && !d) return false;
  const build: Build = d?.build ?? { case: 'ray', placed: [], laid: [], fitted: [] };
  if (!filled(build, s.hook.sources, cmd.fills, (src) => src.device === null || src.device === d?.n)) return false;
  const takes = d !== null && cmd.fills.some((f) => 'grip' in f || s.hook.sources[f.source - 1]!.device === d.n);
  if (takes) layOnBench(s, d);
  s.hook.bench = { job: 'fill', device: takes ? d.n : null, fills: cmd.fills.map((f) => ({ ...f })), done: 0, need: fillMeasures(build, s.hook.sources, cmd.fills) * BENCH.fillTicks };
  return true;
}

/** `pickup`: the device lying on the bench or hung on the rack into the empty hand, at the workbench, unless the bench is working on it. */
export function pickUp(s: GameState, n: number): boolean {
  const d = deviceOf(s, n);
  if (!stationAt(s, 'workbench') || !d || !atWorkbench(d) || s.scientist.hand !== null || s.hook.bench?.device === n) return false;
  d.where = 'hand';
  delete d.peg;
  s.scientist.hand = { kind: 'device', n: d.n };
  return true;
}

/** `putdown`: the device in hand set down at the workbench: hung on the rack's first free peg, else on the bench. */
export function putDown(s: GameState): boolean {
  const d = deviceOf(s, deviceInHand(s.scientist));
  if (!stationAt(s, 'workbench') || !d) return false;
  hang(s, d);
  return true;
}

/**
 * `dismantle`: a device lying on the bench or hung on the rack taken apart, at the workbench with nothing else under
 * way there. One on the rack comes off its peg onto the bench for the work, as it was (an emitter stays as it is).
 */
export function startDismantle(s: GameState, n: number): boolean {
  const d = deviceOf(s, n);
  if (!stationAt(s, 'workbench') || s.hook.bench || !d || !atWorkbench(d) || !canAct(s)) return false;
  d.where = 'bench';
  delete d.peg;
  s.hook.bench = { job: 'dismantle', device: d.n, done: 0, need: HOOK.dismantleTicks };
  return true;
}

/** One more flaw dealt to Device `n` on the `fever` stream, of a kind it hasn't, hidden in the laws. */
function dealFlaw(s: GameState, n: number): void {
  const left = FLAW_IDS.filter((f) => FLAWS[f].built && !s.laws.flaws.some((x) => x.device === n && x.flaw === f));
  s.laws.flaws.push({ device: n, flaw: pick(s.rng.fever, left), odds: pick(s.rng.fever, FLAW_ODDS) });
}

/**
 * A device made before, after work on it at the bench: its ends as its sources feed it now, the pages of what they
 * carry opened, and its page's part lines: the arrangement's as it is now (`replace`), or, after fills alone, what
 * they were with any part now fed added.
 */
function refit(s: GameState, d: Device, replace: boolean): void {
  d.ends = flowOf(d.build, s.hook.pieces, s.hook.sources).ends;
  const keys = blueprintOf(d.build, d.ends, s.hook.pieces, s.hook.sources);
  for (const k of keys) meet(s, k);
  const page = s.known.devices.find((x) => x.n === d.n)!;
  page.parts = replace ? keys : [...page.parts, ...keys.filter((k) => !page.parts.includes(k))];
}

/** A tick of fill work: each `BENCH.fillTicks` of it puts a measure into the first of the fills not yet full. */
function tickFill(s: GameState, w: Extract<HookState['bench'], { job: 'fill' }>): void {
  const d = deviceOf(s, w.device);
  if (++w.done % BENCH.fillTicks === 0) {
    for (const f of w.fills) {
      if ('grip' in f) {
        const grip = d!.build.fitted.find((x) => x.thing === 'grip')!;
        if ((grip.level ?? 0) >= OUTSIDE.grip.holds) continue;
        grip.level = (grip.level ?? 0) + 1;
      } else {
        const src = s.hook.sources[f.source - 1]!;
        if (src.level >= fullOf(src)) continue;
        src.level++;
        src.energy = f.energy;
      }
      break;
    }
  }
  if (w.done < w.need) return;
  s.hook.bench = null;
  if (!d) return;
  refit(s, d, false);
  hang(s, d);
}

/** A tick at the bench: work goes on only while the scientist is there. */
export function tickBench(s: GameState): void {
  const w = s.hook.bench;
  if (!w) return;
  if (!stationAt(s, 'workbench')) {
    if (w.job === 'fever') w.brokenOff = true;
    return;
  }
  if (w.job === 'fever' && (harmState(s.bodies[s.scientist.body]!) !== 'well' || s.clock.unrested)) w.hurt = true;
  if (!worksThisTick(s)) return;
  if (w.job === 'dismantle') {
    const d = deviceOf(s, w.device);
    if (!d || d.where !== 'bench') {
      s.hook.bench = null;
      return;
    }
    if (++w.done >= w.need) {
      for (const p of s.hook.pieces) if (p.device === d.n && !p.ruined) p.device = null;
      for (const x of s.hook.sources) if (x.device === d.n) x.device = null;
      d.where = 'apart';
      s.hook.bench = null;
    }
    return;
  }
  if (w.job === 'fill') return tickFill(s, w);
  if (w.job !== 'fever' || ++w.done < w.need) return;
  s.hook.bench = null;
  const n = w.device;
  const { core, mods } = buildKinds(s.hook.pieces, w.build);
  if (w.reopened) {
    // The device opened again is what was closed. Broken off, one more flaw, if the arrangement changed.
    const d = deviceOf(s, n)!;
    const changed = !sameBuild(d.build, w.build);
    Object.assign(d, { core, mods, build: w.build });
    refit(s, d, changed);
    if (changed && w.brokenOff && s.laws.flaws.filter((x) => x.device === n).length < BENCH.maxFlaws) dealFlaw(s, n);
    hang(s, d);
    return;
  }
  s.hook.devices.push({ n, core, mods, build: w.build, ends: w.ends, on: false, where: 'bench', at: null, dial: 1 });
  hang(s, s.hook.devices.at(-1)!);
  const count = 1 + (w.brokenOff ? 1 : 0) + (w.hurt ? 1 : 0);
  for (let i = 0; i < count; i++) dealFlaw(s, n);
  s.known.devices.push({ n, parts: blueprintOf(w.build, w.ends, s.hook.pieces, s.hook.sources), trials: [], flaws: [] });
}
